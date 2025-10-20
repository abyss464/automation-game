// centralSystem.js

const ItemTypes = {
    'water': { name: '水' },
    'salt': { name: '盐' },
    'iron_ore': { name: '铁矿石' },
    'iron_plate': { name: '铁板' },
    'salt_water': { name: '盐水' },
    'circuit_board': { name: '电路板' },
};

const CardTypes = {
    // --- 1. 资源卡 ---
    'water_source': {
        name: '水资源',
        type: 'resource',
        input: 0,  // 输入点数量
        output: 1, // 输出点数量
        recipes: [{
            inputs: {}, // 配方输入
            outputs: { 'water': 1 }, // 配方输出
            speed: 1, // 每秒产出单位
        }],
        storage: { // 存储定义
            input: 0,          // 前存储（输入物质）
            output: 10,        // 后存储（输出物质）
            outputFullStops: true, // 后存储满后停止合成
        },
        shop: { // 商店相关
            isSold: true,
            price: 10,
        },
        synthesis: { // 卡片合成表
            canBeSynthesized: false,
        }
    },
    'salt_mine': {
        name: '盐矿',
        type: 'resource',
        input: 0,
        output: 1,
        recipes: [{
            inputs: {},
            outputs: { 'salt': 1 },
            speed: 0.5,
        }],
        storage: { input: 0, output: 10, outputFullStops: true },
        shop: { isSold: true, price: 50 },
        synthesis: { canBeSynthesized: false }
    },
    'iron_mine': {
        name: '铁矿',
        type: 'resource',
        input: 0,
        output: 1,
        recipes: [{
            inputs: {},
            outputs: { 'iron_ore': 1 },
            speed: 0.5,
        }],
        storage: { input: 0, output: 10, outputFullStops: true },
        shop: { isSold: true, price: 80 },
        synthesis: { canBeSynthesized: false }
    },

    // --- 2. 加工卡 ---
    'mixer': {
        name: '盐水混合器',
        type: 'processing',
        input: 2,
        output: 1,
        recipes: [{
            inputs: { 'water': 1, 'salt': 1 },
            outputs: { 'salt_water': 1 },
            speed: 0.8,
        }],
        storage: { input: 10, output: 10, outputFullStops: true },
        shop: { isSold: true, price: 200 },
        synthesis: { canBeSynthesized: false }
    },
    'smelter': { 
        name: '熔炉',
        type: 'processing',
        input: 1,
        output: 1,
        recipes: [{
            inputs: { 'iron_ore': 2 },
            outputs: { 'iron_plate': 1 },
            speed: 0.5,
        }],
        storage: { input: 10, output: 10, outputFullStops: true },
        shop: { isSold: true, price: 150 },
        synthesis: { canBeSynthesized: false }
    },

    // --- 3. 特殊卡片 (仓库 & 合成) ---
    'depot': { // 将输入物品存储到全局仓库的特殊卡片
        name: '仓库入口',
        type: 'depot',
        input: 1, // 通用输入点
        output: 0,
        recipes: [], // 无配方
        storage: { input: 20, output: 0 },
        shop: { isSold: true, price: 300 },
        synthesis: { canBeSynthesized: false }
    },
    'depot_output': { // *** 新增: 仓库出口卡片 ***
        name: '仓库出口',
        type: 'depot_output', // 新的特殊类型
        input: 0,
        output: 1, // 一个通用输出点
        recipes: [],
        storage: {
            input: 0,
            output: 10,         // 需要后存储来缓冲输出的物品
            outputFullStops: true
        },
        shop: { isSold: true, price: 300 },
        synthesis: { canBeSynthesized: false }
    },
    'advanced_mixer': { // 只能通过合成获得的卡片
        name: '高级混合器',
        type: 'processing',
        input: 2,
        output: 2,
        recipes: [
            { // 配方1: 更高效
                inputs: { 'water': 1, 'salt': 1 },
                outputs: { 'salt_water': 2 },
                speed: 1.5,
            },
            { // 配方2: 生产新物品
                inputs: { 'iron_plate': 1, 'water': 5 },
                outputs: { 'circuit_board': 1},
                speed: 0.2
            }
        ],
        storage: { input: 20, output: 20, outputFullStops: true },
        shop: { isSold: false }, // 商店不出售
        synthesis: {
            canBeSynthesized: true, // 可以被合成
            recipe: { // 合成配方
                items: { 'iron_plate': 10, 'salt_water': 20 },
                cards: { 'mixer': 1 }
            }
        }
    },

    // --- 4. 售出卡 ---
    'market': {
        name: '售出卡',
        type: 'sell',
        input: 1, // 通用输入点
        output: 0,
        recipes: [],
        storage: { input: 100, output: 0 },
        shop: { isSold: true, price: 150 },
        synthesis: { canBeSynthesized: false }
    }
};

// 为 'market' 卡片定义物品售价
const ItemSellPrices = {
    'water': 1,
    'salt': 2,
    'salt_water': 5,
    'iron_ore': 4,
    'iron_plate': 10,
    'circuit_board': 50,
};

module.exports = { ItemTypes, CardTypes, ItemSellPrices };
