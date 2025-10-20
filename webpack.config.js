// webpack.config.js
const path = require('path');

module.exports = {
  // 模式
  mode: 'production', // 打包时建议使用 'production' 模式以优化体积和性能
  // 入口文件
  entry: './renderer.js', 
  // 输出配置
  output: {
    path: path.resolve(__dirname, 'dist'), // 输出目录
    filename: 'bundle.js', // 输出文件名
  },
  // 模块处理规则
  module: {
    rules: [
      {
        test: /\.(js|jsx)$/, // 匹配 .js 和 .jsx 文件
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: ['@babel/preset-env', '@babel/preset-react'],
          },
        },
      },
      {
        test: /\.css$/,
        use: [
          'style-loader',
          'css-loader',
        ],
      },
    ],
  },
  // 解析配置
  resolve: {
    extensions: ['.js', '.jsx'],
  },
  // 开发者工具
  devtool: 'source-map',
  // 目标
  target: 'electron-renderer',

  // ******************** 关键新增部分 ********************
  // 将原生模块声明为外部依赖
  externals: {
    'sqlite3': "commonjs sqlite3"
  }
  // ******************************************************
};
