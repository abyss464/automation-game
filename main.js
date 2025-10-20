const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

const isDev = !app.isPackaged;
const resourcesPath = isDev ? __dirname : process.resourcesPath;

// 从外部加载配置文件，并引入新增的 ItemSellPrices
const { CardTypes, ItemTypes, ItemSellPrices } = require(path.join(resourcesPath, 'centralSystem.js'));
const db = require('./database.js');

if (isDev) {
    try { require('electron-reloader')(module); } catch (_) {}
}

let mainWindow;
let gameState = null;
let gameLoopInterval = null;
const TICK_RATE = 1000;

function createInitialGameState() {
    return {
        nodes: [],
        edges: [],
        player: { 
            points: 500, // 初始点数
            // 初始卡片库存
            inventory: { 'water_source': 2, 'mixer': 1, 'market': 1, 'depot': 1, 'iron_mine': 1, 'smelter': 1 },
            // 新增：全局物品仓库，用于测试合成
            warehouse: { 'iron_plate': 20, 'salt_water': 30 }
        },
        nodeData: {},
        nextNodeId: 0,
    };
}

function gameTick() {
    if (!gameState) return;

    // 1. 生产/加工/特殊逻辑
    gameState.nodes.forEach(node => {
        const cardType = CardTypes[node.data.cardTypeId];
        const nodeState = gameState.nodeData[node.id];
        
        switch (cardType.type) {
            case 'resource':
            case 'processing':
                // 检查后存储是否已满
                const outputBufferTotal = Object.values(nodeState.outputBuffer || {}).reduce((a, b) => a + b, 0);
                if (cardType.storage.outputFullStops && outputBufferTotal >= cardType.storage.output) {
                    return; // 后存储满，停止本轮生产
                }

                // 统一的配方处理逻辑
                cardType.recipes.forEach(recipe => {
                    // 根据当前输入物和速度，计算本轮能执行的最大次数
                    let maxRunsPossible = recipe.speed * (TICK_RATE / 1000);

                    // 检查输入物是否足够
                    for (const item in recipe.inputs) {
                        if (recipe.inputs[item] > 0) {
                            const possibleRunsFromThisItem = (nodeState.inputBuffer[item] || 0) / recipe.inputs[item];
                            maxRunsPossible = Math.min(maxRunsPossible, possibleRunsFromThisItem);
                        }
                    }

                    if (maxRunsPossible > 0) {
                        // 消耗输入物
                        for (const item in recipe.inputs) {
                            nodeState.inputBuffer[item] -= recipe.inputs[item] * maxRunsPossible;
                        }
                        // 产出物品
                        nodeState.outputBuffer = nodeState.outputBuffer || {};
                        for (const item in recipe.outputs) {
                             nodeState.outputBuffer[item] = (nodeState.outputBuffer[item] || 0) + recipe.outputs[item] * maxRunsPossible;
                        }
                    }
                });
                break;

                case 'depot_output':
                    const itemToOutput = nodeState.selectedItem;
                    if (!itemToOutput || (gameState.player.warehouse[itemToOutput] || 0) <= 0) {
                        return; // 未选择物品或仓库中没有该物品
                    }
                    
                    const freeSpace = cardType.storage.output - outputBufferTotal;
                    if (freeSpace <= 0) {
                        return; // 后存储满
                    }
                    
                    const amountToTransfer = Math.min(
                        1 * (TICK_RATE / 1000), // 卡片速度
                        gameState.player.warehouse[itemToOutput],
                        freeSpace
                    );
                    
                    if (amountToTransfer > 0) {
                        gameState.player.warehouse[itemToOutput] -= amountToTransfer;
                        nodeState.outputBuffer[itemToOutput] = (nodeState.outputBuffer[itemToOutput] || 0) + amountToTransfer;
                    }
                    break;

            case 'depot': // **新增：仓库入口卡片逻辑**
                // 将输入缓冲区的物品移动到全局仓库
                for(const item in nodeState.inputBuffer) {
                    if (nodeState.inputBuffer[item] > 0) {
                        gameState.player.warehouse[item] = (gameState.player.warehouse[item] || 0) + nodeState.inputBuffer[item];
                        nodeState.inputBuffer[item] = 0; // 移动后清空
                    }
                }
                break;
                
            case 'sell':
                for (const item in nodeState.inputBuffer) {
                    if (nodeState.inputBuffer[item] > 0 && ItemSellPrices[item]) {
                        gameState.player.points += nodeState.inputBuffer[item] * ItemSellPrices[item];
                        nodeState.inputBuffer[item] = 0;
                    }
                }
                break;
        }
    });

    // 2. 输送 (沿连接线)
    gameState.edges.forEach(edge => {
        const sourceNodeState = gameState.nodeData[edge.source];
        const targetNodeState = gameState.nodeData[edge.target];
        if (!sourceNodeState || !targetNodeState) return;
        
        const targetNode = gameState.nodes.find(n => n.id === edge.target);
        if (!targetNode) return;
        const targetCardType = CardTypes[targetNode.data.cardTypeId];

        // 检查目标节点前存储的剩余空间
        const targetInputBufferTotal = Object.values(targetNodeState.inputBuffer || {}).reduce((a, b) => a + b, 0);
        const targetFreeSpace = targetCardType.storage.input - targetInputBufferTotal;

        if (targetFreeSpace <= 0) return; // 目标前存储已满
        const sourceNode = gameState.nodes.find(n => n.id === edge.source);
        const sourceCardType = CardTypes[sourceNode.data.cardTypeId];
        
        // 如果源是仓库出口, 它输出的物品是它内部状态决定的, 而不是handle ID
        const itemToTransfer = sourceCardType.type === 'depot_output'
            ? sourceNodeState.selectedItem
            : edge.sourceHandle;

        if (sourceNodeState.outputBuffer && sourceNodeState.outputBuffer[itemToTransfer] > 0) {
            const amountToTransfer = Math.min(
                sourceNodeState.outputBuffer[itemToTransfer],
                1 * (TICK_RATE / 1000), // 基础传输速度
                targetFreeSpace
            );

            if (amountToTransfer > 0) {
                targetNodeState.inputBuffer[itemToTransfer] = (targetNodeState.inputBuffer[itemToTransfer] || 0) + amountToTransfer;
                sourceNodeState.outputBuffer[itemToTransfer] -= amountToTransfer;
            }
        }
    });

    // 3. 更新UI
    updateFrontend();
}


function startGameLoop() {
    if (gameLoopInterval) clearInterval(gameLoopInterval);
    gameLoopInterval = setInterval(gameTick, TICK_RATE);
}

function stopGameLoop() {
    if (gameLoopInterval) clearInterval(gameLoopInterval);
    gameLoopInterval = null;
}

function updateFrontend() {
    if (mainWindow && gameState) {
        mainWindow.webContents.send('update-game-state', gameState);
    }
}
// --- 窗口创建 (无变化) ---
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    mainWindow.loadFile('index.html');
    if (isDev) mainWindow.webContents.openDevTools();
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        stopGameLoop();
        app.quit();
    }
});

// --- IPC 通信处理 (有新增和修改) ---

ipcMain.on('start-new-game', () => {
    gameState = createInitialGameState();
    startGameLoop();
    mainWindow.webContents.send('game-started', {
        initialState: gameState,
        definitions: { CardTypes, ItemTypes }
    });
});

ipcMain.handle('load-game', async (event, slotName) => {
    try {
        gameState = await db.loadGame(slotName);
        startGameLoop();
        mainWindow.webContents.send('game-started', {
            initialState: gameState,
            definitions: { CardTypes, ItemTypes }
        });
        return { success: true };
    } catch(error) {
        console.error('Failed to load game:', error);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('get-save-slots', async () => await db.getSaveSlots());

ipcMain.on('save-game', (event, slotName) => {
    if (gameState) {
        db.saveGame(slotName, gameState).catch(err => console.error(err));
    }
});

ipcMain.on('add-node', (event, { cardTypeId, position }) => {
    if (!gameState || (gameState.player.inventory[cardTypeId] || 0) <= 0) return;
    
    gameState.player.inventory[cardTypeId]--;
    const newNodeId = `node_${gameState.nextNodeId++}`;
    const newNode = { id: newNodeId, type: 'custom', position, data: { cardTypeId }, };
    gameState.nodes.push(newNode);
 
    const cardType = CardTypes[cardTypeId];
    gameState.nodeData[newNodeId] = {
        inputBuffer: {},
        outputBuffer: {},
        // 为新卡片设置初始状态
        selectedItem: cardType.type === 'depot_output' ? null : undefined,
    };
    updateFrontend();
});

ipcMain.on('set-depot-output-item', (event, { nodeId, itemId }) => {
    if (gameState && gameState.nodeData[nodeId]) {
        gameState.nodeData[nodeId].selectedItem = itemId ? itemId : null; // 如果选择空值，则设为null
        // 不需要立即 updateFrontend，因为游戏循环会自动处理
    }
});

ipcMain.on('add-edge', (event, edge) => {
    if (!gameState) return;
    const cleanEdge = { id: edge.id, source: edge.source, target: edge.target, sourceHandle: edge.sourceHandle, targetHandle: edge.targetHandle };
    gameState.edges.push(cleanEdge);
    updateFrontend();
});

ipcMain.on('remove-edge', (event, edgeId) => {
    if (!gameState) return;
    gameState.edges = gameState.edges.filter(e => e.id !== edgeId);
    updateFrontend();
});

ipcMain.on('update-node-position', (event, { nodeId, position }) => {
    if (!gameState) return;
    const node = gameState.nodes.find(n => n.id === nodeId);
    if (node) node.position = position;
});

// **修改：购买卡片逻辑**
ipcMain.on('buy-card', (event, cardTypeId) => {
    if (!gameState) return;
    const cardType = CardTypes[cardTypeId];
    if (cardType && cardType.shop.isSold && gameState.player.points >= cardType.shop.price) {
        gameState.player.points -= cardType.shop.price;
        gameState.player.inventory[cardTypeId] = (gameState.player.inventory[cardTypeId] || 0) + 1;
        updateFrontend();
    }
});

ipcMain.on('recycle-node', (event, nodeId) => {
    if (!gameState) return;
    const nodeIndex = gameState.nodes.findIndex(n => n.id === nodeId);
    if (nodeIndex === -1) return;

    const [removedNode] = gameState.nodes.splice(nodeIndex, 1);
    gameState.edges = gameState.edges.filter(edge => edge.source !== nodeId && edge.target !== nodeId);
    delete gameState.nodeData[nodeId];

    const cardTypeId = removedNode.data.cardTypeId;
    if (cardTypeId) {
        gameState.player.inventory[cardTypeId] = (gameState.player.inventory[cardTypeId] || 0) + 1;
    }
    updateFrontend();
});

// **新增：处理卡片合成请求**
ipcMain.on('synthesize-card', (event, cardTypeId) => {
    if (!gameState) return;
    const cardToSynthesize = CardTypes[cardTypeId];
    if (!cardToSynthesize || !cardToSynthesize.synthesis.canBeSynthesized) return;
    
    const recipe = cardToSynthesize.synthesis.recipe;
    
    // 检查物品和卡片是否足够
    const hasEnoughItems = Object.entries(recipe.items).every(([id, qty]) => (gameState.player.warehouse[id] || 0) >= qty);
    const hasEnoughCards = Object.entries(recipe.cards).every(([id, qty]) => (gameState.player.inventory[id] || 0) >= qty);

    if (hasEnoughItems && hasEnoughCards) {
        // 消耗材料
        Object.entries(recipe.items).forEach(([id, qty]) => { gameState.player.warehouse[id] -= qty; });
        Object.entries(recipe.cards).forEach(([id, qty]) => { gameState.player.inventory[id] -= qty; });
        
        // 获得新卡片
        gameState.player.inventory[cardTypeId] = (gameState.player.inventory[cardTypeId] || 0) + 1;
        
        updateFrontend();
    }
});
