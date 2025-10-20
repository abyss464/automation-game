const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const { app } = require('electron'); // *** 新增：引入 app ***
 
// *** 关键修改：将数据库路径设置到 userData 目录 ***
const userDataPath = app.getPath('userData');
const dbPath = path.join(userDataPath, 'saves.db');

// 确保存档目录存在
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        db.run(`CREATE TABLE IF NOT EXISTS saves (
            id INTEGER PRIMARY KEY,
            slotName TEXT NOT NULL UNIQUE,
            gameState TEXT NOT NULL,
            updatedAt TEXT NOT NULL
        )`);
    }
});

function saveGame(slotName, gameState) {
    return new Promise((resolve, reject) => {
        const gameStateString = JSON.stringify(gameState);
        const updatedAt = new Date().toISOString();
        db.run(`INSERT OR REPLACE INTO saves (slotName, gameState, updatedAt) VALUES (?, ?, ?)`,
            [slotName, gameStateString, updatedAt],
            function (err) {
                if (err) {
                    console.error('Error saving game:', err);
                    return reject(err);
                }
                console.log(`Game saved to slot: ${slotName}`);
                resolve();
            }
        );
    });
}

function loadGame(slotName) {
    return new Promise((resolve, reject) => {
        db.get(`SELECT gameState FROM saves WHERE slotName = ?`, [slotName], (err, row) => {
            if (err) {
                return reject(err);
            }
            if (row) {
                resolve(JSON.parse(row.gameState));
            } else {
                reject(new Error(`Save slot "${slotName}" not found.`));
            }
        });
    });
}

function getSaveSlots() {
    return new Promise((resolve, reject) => {
        db.all(`SELECT slotName, updatedAt FROM saves ORDER BY updatedAt DESC`, [], (err, rows) => {
            if (err) {
                return reject(err);
            }
            resolve(rows);
        });
    });
}

module.exports = {
    saveGame,
    loadGame,
    getSaveSlots,
};
