// CustomNode.js (已更新)
import React, { memo, useMemo } from 'react';
import { Handle, Position } from '@xyflow/react';

const CustomNode = memo(({ data }) => {
    // *** 新增 playerWarehouse 从 data 中解构出来 ***
    const { cardTypeId, definitions, nodeState, id: nodeId, playerWarehouse } = data;
    const cardType = definitions?.CardTypes?.[cardTypeId];

    const { inputHandles, outputHandles } = useMemo(() => {
        if (!cardType) return { inputHandles: [], outputHandles: [] };
        
        const inputs = new Set();
        if (cardType.recipes) cardType.recipes.forEach(r => Object.keys(r.inputs).forEach(item => inputs.add(item)));
        if (cardType.input > 0 && inputs.size === 0) inputs.add('generic_input');

        const outputs = new Set();
        if (cardType.recipes) cardType.recipes.forEach(r => Object.keys(r.outputs).forEach(item => outputs.add(item)));
        // ** 让仓库出口卡有一个通用输出点 **
        if (cardType.type === 'depot_output') outputs.add('generic_output');

        return {
            inputHandles: Array.from(inputs).map(item => ({ id: item, name: definitions.ItemTypes[item]?.name || '任意输入' })),
            outputHandles: Array.from(outputs).map(item => ({ id: item, name: definitions.ItemTypes[item]?.name || '任意输出'})),
        };
    }, [cardType, definitions]);

    if (!cardType) return <div className="react-flow__node-custom">Loading...</div>;

    // ** 当选择器改变时，通知后端 **
    const handleItemSelection = (event) => {
        window.electronAPI.send('set-depot-output-item', { nodeId, itemId: event.target.value });
    };

    let content = "状态未知";
    if (nodeState && cardType) {
        const inputStock = Object.values(nodeState.inputBuffer || {}).reduce((a, b) => a + b, 0);
        const outputStock = Object.values(nodeState.outputBuffer || {}).reduce((a, b) => a + b, 0);

        content = (
            <>
                {cardType.type === 'depot_output' && (
                    <div className="node-control">
                        <label>输出:</label>
                        <select className="node-selector" value={nodeState.selectedItem || ""} onChange={handleItemSelection}>
                            <option value="">--选择物质--</option>
                            {/* 从传入的 playerWarehouse 构建选项 */}
                            {playerWarehouse && Object.keys(playerWarehouse).map(item => (
                                <option key={item} value={item}>{definitions.ItemTypes[item]?.name}</option>
                            ))}
                        </select>
                    </div>
                )}
                {cardType.storage.input > 0 && <div>前存储: {inputStock.toFixed(1)} / {cardType.storage.input}</div>}
                {cardType.storage.output > 0 && <div>后存储: {outputStock.toFixed(1)} / {cardType.storage.output}</div>}
                <hr style={{borderColor: '#555', margin: '4px 0'}} />
                {Object.entries(nodeState.outputBuffer || {}).map(([item, qty]) => (
                    qty > 0.01 && <div key={item}> › {definitions.ItemTypes[item]?.name}: {qty.toFixed(1)}</div>
                ))}
            </>
        );
    }

    return (
        <div className="react-flow__node-custom">
            {inputHandles.map((handle, index) => (
                <Handle key={handle.id} type="target" position={Position.Left} id={handle.id}
                        style={{ top: `${(100 / (inputHandles.length + 1)) * (index + 1)}%` }}/>
            ))}
            
            <div className="custom-node-header">{cardType.name} #{nodeId.split('_')[1]}</div>
            <div className="custom-node-content">{content}</div>

            {outputHandles.map((handle, index) => (
                 <Handle key={handle.id} type="source" position={Position.Right} id={handle.id}
                         style={{ top: `${(100 / (outputHandles.length + 1)) * (index + 1)}%` }}/>
            ))}
        </div>
    );
});

export default CustomNode;
