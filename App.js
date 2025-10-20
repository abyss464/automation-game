// App.js (已更新)
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    ReactFlow,
    ReactFlowProvider,
    addEdge,
    Controls,
    Background,
    useNodesState,
    useEdgesState,
    useOnSelectionChange, // *** 新增 hook ***
    Panel, // *** 新增组件 ***
} from '@xyflow/react';
import '@xyflow/react/dist/style.css'; 
import CustomNode from './CustomNode';

// --- 子组件 (StartMenu, UIPanel, ModeSwitcher) 保持不变，但为了完整性放在这里 ---

const StartMenu = ({ onNewGame, onLoadGameRequest }) => {
    const [showLoad, setShowLoad] = useState(false);
    const [saveSlots, setSaveSlots] = useState([]);
    const handleLoadClick = async () => {
        const slots = await window.electronAPI.invoke('get-save-slots');
        setSaveSlots(slots);
        setShowLoad(true);
    };
    return (
        <div className="start-menu">
            <h1>自动化工厂</h1>
            {!showLoad ? (
                <>
                    <button onClick={onNewGame}>开始新游戏</button>
                    <button onClick={handleLoadClick}>读取存档</button>
                </>
            ) : (
                <div className="save-slots">
                    <h2>选择一个存档</h2>
                    <ul>
                        {saveSlots.length > 0 ? saveSlots.map(slot => (
                            <li key={slot.slotName} onClick={() => onLoadGameRequest(slot.slotName)}>
                                {slot.slotName} - {new Date(slot.updatedAt).toLocaleString()}
                            </li>
                        )) : <p>没有找到存档</p>}
                    </ul>
                    <button onClick={() => setShowLoad(false)}>返回</button>
                </div>
            )}
        </div>
    );
};

const UIPanel = ({ title, children, defaultOpen = true }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className="ui-panel">
            <div className="panel-header" onClick={() => setIsOpen(!isOpen)}>
                {title} {isOpen ? '[-]' : '[+]'}
            </div>
            {isOpen && <div className="panel-content">{children}</div>}
        </div>
    );
};

const ModeSwitcher = ({ currentMode, onModeChange }) => (
    <div className="mode-switcher">
        <button onClick={() => onModeChange('pan')} disabled={currentMode === 'pan'}>移动</button>
        <button onClick={() => onModeChange('select')} disabled={currentMode === 'select'}>选择</button>
    </div>
);
 
const SynthesizerPanel = ({ definitions, playerState }) => {
    const [selectedCardId, setSelectedCardId] = useState(null);
 
    const synthesizableCards = useMemo(() =>
        Object.entries(definitions.CardTypes).filter(
            ([, card]) => card.synthesis.canBeSynthesized
        ),
    [definitions.CardTypes]);
 
    if (synthesizableCards.length === 0) {
        return <p>没有可合成的卡片。</p>;
    }
    
    const selectedCard = selectedCardId ? definitions.CardTypes[selectedCardId] : null;
 
    const handleSynthesize = () => {
        if (selectedCardId) {
            window.electronAPI.send('synthesize-card', selectedCardId);
        }
    };
 
    const checkCanSynthesize = (card) => {
        if (!card) return false;
        const recipe = card.synthesis.recipe;
        const hasEnoughItems = Object.entries(recipe.items).every(([id, qty]) => (playerState.warehouse[id] || 0) >= qty);
        const hasEnoughCards = Object.entries(recipe.cards).every(([id, qty]) => (playerState.inventory[id] || 0) >= qty);
        return hasEnoughItems && hasEnoughCards;
    };
    
    const canSynthesizeSelected = checkCanSynthesize(selectedCard);
 
    return (
        <div className="synthesizer">
            <div className="synth-card-list">
                {synthesizableCards.map(([id, card]) => (
                    <button key={id} onClick={() => setSelectedCardId(id)} disabled={selectedCardId === id}>
                        {card.name}
                    </button>
                ))}
            </div>
            {selectedCard && (
                <div className="synth-recipe">
                    <h4>合成: {selectedCard.name}</h4>
                    <h5>需要材料:</h5>
                    <ul>
                        {Object.entries(selectedCard.synthesis.recipe.items).map(([id, qty]) => {
                            const have = playerState.warehouse[id] || 0;
                            const style = have >= qty ? { color: 'lightgreen' } : { color: 'salmon' };
                            return <li key={id} style={style}>- {definitions.ItemTypes[id]?.name}: {qty} (拥有: {Math.floor(have)})</li>
                        })}
                    </ul>
                     <h5>需要卡片:</h5>
                    <ul>
                         {Object.entries(selectedCard.synthesis.recipe.cards).map(([id, qty]) => {
                            const have = playerState.inventory[id] || 0;
                            const style = have >= qty ? { color: 'lightgreen' } : { color: 'salmon' };
                            return <li key={id} style={style}>- {definitions.CardTypes[id]?.name}: {qty} (拥有: {have})</li>
                        })}
                    </ul>
                    <button onClick={handleSynthesize} disabled={!canSynthesizeSelected}>
                        {canSynthesizeSelected ? '合成' : '材料不足'}
                    </button>
                </div>
            )}
        </div>
    );
}



// 定义节点类型映射
const nodeTypes = { custom: CustomNode };


// 游戏主组件
const Game = ({ initialState, definitions }) => {
    const [nodes, setNodes, onNodesChange] = useNodesState(initialState.nodes);
    const [edges, setEdges, onEdgesChange] = useEdgesState(initialState.edges);
    const [playerState, setPlayerState] = useState(initialState.player);
    const [interactionMode, setInteractionMode] = useState('pan');
    const reactFlowWrapper = useRef(null); 
    const [reactFlowInstance, setReactFlowInstance] = useState(null);
    const [activePopup, setActivePopup] = useState(null);
 
    useEffect(() => {
        const removeListener = window.electronAPI.on('update-game-state', (gameState) => {
            setPlayerState(gameState.player); // 更新玩家状态，包括新的仓库
            setNodes(currentNodes =>
                gameState.nodes.map(node => ({
                    ...node,
                    position: currentNodes.find(n => n.id === node.id)?.position || node.position,
                    data: {
                        ...node.data,
                        id: node.id,
                        definitions: definitions,
                        nodeState: gameState.nodeData[node.id],
                        playerWarehouse: gameState.player.warehouse,
                    }
                }))
            );
            setEdges(gameState.edges);
        });
        return () => removeListener();
    }, [setNodes, setEdges, definitions]);
 
    // --- 其他 Hooks (onConnect, onEdgeDoubleClick, etc.) 保持不变 ---
    const onConnect = useCallback((params) => {
        const newEdge = { 
            ...params, 
            id: `edge-${params.source}${params.sourceHandle}-${params.target}${params.targetHandle}` 
        };
        setEdges((eds) => addEdge(newEdge, eds));
        window.electronAPI.send('add-edge', newEdge);
    }, [setEdges]);
 
    const onEdgeDoubleClick = useCallback((event, edge) => {
        event.stopPropagation();
        setEdges((eds) => eds.filter(e => e.id !== edge.id));
        window.electronAPI.send('remove-edge', edge.id);
    }, [setEdges]);
 
    const onNodeDoubleClick = useCallback((event, node) => {
        event.stopPropagation();
        window.electronAPI.send('recycle-node', node.id);
    }, []);
 
    const isValidConnection = useCallback((connection) => {
        const sourceHandleHasConnection = edges.some(e => e.source === connection.source && e.sourceHandle === connection.sourceHandle);
        const targetHandleHasConnection = edges.some(e => e.target === connection.target && e.targetHandle === connection.targetHandle);
        return !sourceHandleHasConnection && !targetHandleHasConnection;
 
    },[edges]);
 
    const onNodeDragStop = useCallback((event, node) => {
        window.electronAPI.send('update-node-position', { nodeId: node.id, position: node.position });
    }, []);
 
    const onDragOver = useCallback((event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
    }, []);
    
    const onDrop = useCallback((event) => {
        event.preventDefault();
        if (!reactFlowWrapper.current || !reactFlowInstance) return;
 
        const cardTypeId = event.dataTransfer.getData('application/reactflow');
        if (!cardTypeId) return;
 
        const reactFlowBounds = reactFlowWrapper.current.getBoundingClientRect();
        const position = reactFlowInstance.screenToFlowPosition({
            x: event.clientX - reactFlowBounds.left,
            y: event.clientY - reactFlowBounds.top,
        });
 
        window.electronAPI.send('add-node', { cardTypeId, position });
    }, [reactFlowInstance]);
    
    const onDragStart = (event, cardTypeId) => {
        event.dataTransfer.setData('application/reactflow', cardTypeId);
        event.dataTransfer.effectAllowed = 'move';
    };
 
    const handleBuyCard = (cardTypeId) => window.electronAPI.send('buy-card', cardTypeId);
    const handleSaveGame = () => {
        const slotName = prompt("请输入存档名称", `save_${new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-')}`);
        if (slotName) window.electronAPI.send('save-game', slotName);
    };
 
    const inventoryCards = useMemo(() => Object.entries(playerState.inventory || {}).filter(([, qty]) => qty > 0), [playerState.inventory]);
    const shopCards = useMemo(() => 
        Object.entries(definitions.CardTypes).filter(([, card]) => card.shop.isSold), 
    [definitions.CardTypes]);


    const proOptions = { hideAttribution: true };
 
    return (
        <div className="game-layout">
            <div className="react-flow-wrapper" ref={reactFlowWrapper}>
                <ReactFlow
                   nodes={nodes}
                   edges={edges}
                   nodeTypes={nodeTypes}
                   onNodesChange={onNodesChange}
                   onEdgesChange={onEdgesChange}
                   onConnect={onConnect}
                   onNodeDragStop={onNodeDragStop}
                   onInit={setReactFlowInstance}
                   onDrop={onDrop}
                   onDragOver={onDragOver}
                   panOnDrag={interactionMode === 'pan'}
                   selectionOnDrag={interactionMode === 'select'}
                   fitView
                   onEdgeDoubleClick={onEdgeDoubleClick}
                   isValidConnection={isValidConnection}
                   onNodeDoubleClick={onNodeDoubleClick}
                   // *** 应用 proOptions ***
                   proOptions={proOptions}
                >
                    <Controls showZoom={false} showInteractive={false} />
                    <Background />
                </ReactFlow>
            </div>
 
            <div className="ui-overlay-container">
                <div className="status-bar">
                    点数: {Math.floor(playerState.points)}
                    <button onClick={handleSaveGame} style={{marginLeft: '20px'}}>保存</button>
                </div>
                <ModeSwitcher currentMode={interactionMode} onModeChange={setInteractionMode} />
                
                <div className="top-right-actions">
                    <button className="action-btn" onClick={() => setActivePopup('shop')}>商店</button>
                    <button className="action-btn" onClick={() => setActivePopup('synth')}>合成</button>
                </div>
 
                {/* *** 修正: 恢复底部面板的完整渲染逻辑 *** */}
                <div className="bottom-panels">
                    <UIPanel title="我的卡片">
                        {inventoryCards.length > 0 ? inventoryCards.map(([id, qty]) => (
                            <div key={id} className="draggable-card" onDragStart={(e) => onDragStart(e, id)} draggable>
                                {definitions.CardTypes[id].name} (x{qty})
                            </div>
                        )) : <p>没有可用的卡片。</p>}
                    </UIPanel>
                    
                    <UIPanel title="仓库" defaultOpen={false}>
                      {Object.entries(playerState.warehouse || {}).length > 0 ? (
                        Object.entries(playerState.warehouse).map(([id, qty]) =>
                          qty > 0.1 && (
                            <div key={id} className="warehouse-item">
                              {definitions.ItemTypes[id]?.name}: {Math.floor(qty)}
                            </div>
                          )
                        )
                      ) : ( <p>仓库是空的。</p> )}
                    </UIPanel>
                </div>
            </div>
 
            {/* 弹出窗口的渲染逻辑 (保持不变) */}
            {activePopup && (
                <div className="popup-overlay" onClick={() => setActivePopup(null)}>
                    <div className="popup-content" onClick={(e) => e.stopPropagation()}>
                        <button className="popup-close-btn" onClick={() => setActivePopup(null)}>×</button>
                        {activePopup === 'shop' && (
                            <>
                                <h2>商店</h2>
                                <div className='panel-content-grid shop-grid'>
                                    {shopCards.map(([id, card]) => (
                                        <div key={id} className="card" onClick={() => handleBuyCard(id)}>
                                            <div className="card-title">{card.name}</div>
                                            <div className="card-content"><p>价格: {card.shop.price} 点</p></div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                        {activePopup === 'synth' && (
                            <>
                                <h2>合成器</h2>
                                <SynthesizerPanel definitions={definitions} playerState={playerState} />
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

// 顶层 App 组件
export default function App() {
    const [gameState, setGameState] = useState(null);
    const [gameData, setGameData] = useState(null);

    useEffect(() => {
        const removeListener = window.electronAPI.on('game-started', ({ initialState, definitions }) => {
            setGameData({ initialState, definitions });
            setGameState('playing');
        });
        // 组件卸载时清理监听器
        return () => removeListener();
    }, []);

    const handleNewGame = () => {
        window.electronAPI.send('start-new-game');
    };

    const handleLoadGameRequest = (slotName) => {
        window.electronAPI.invoke('load-game', slotName);
    };
    
    if (gameState === 'playing' && gameData) {
        return (
            <ReactFlowProvider>
                <Game initialState={gameData.initialState} definitions={gameData.definitions} />
            </ReactFlowProvider>
        );
    }

    return <StartMenu onNewGame={handleNewGame} onLoadGameRequest={handleLoadGameRequest} />;
}
