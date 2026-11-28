const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const TerserPlugin = require("terser-webpack-plugin");
const { DefinePlugin } = require('webpack');

module.exports = (env = {}) => ({
  mode: 'development',
  devtool: 'inline-source-map',
  entry: './src/index.ts',
  module: {
    rules: [
      {
        test: /\.ts$/,
        use: 'ts-loader',
        exclude: /node_modules/,
      },
      {
        test: /\.css$/,
        use: [
          'style-loader',
          'css-loader'
        ]
      },
      {
        test: /\.wasm$/,
        type: 'asset/resource'
      },
      {
        test: /\.mustache$/,
        loader: 'raw-loader',
        options: {
          esModule: false
        }
      }
    ],
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
  },
  output: {
    filename: 'main.js',
    // Files loaded on demand are named after their content, so that a cached one is never outdated.
    chunkFilename: '[contenthash].js',
    assetModuleFilename: '[contenthash][ext]',
    path: path.resolve(__dirname, 'dist'),
    clean: true,
  },
  devServer: {
    static: path.resolve(__dirname, 'dist'),
    port: 8080,
    hot: true,
    watchFiles: path.resolve(__dirname, 'src')
  },
  plugins: [
    // Pass --env scanApi=<url> to save scans to a backend.
    new DefinePlugin({ SCAN_API: JSON.stringify(env.scanApi || '') }),
    new HtmlWebpackPlugin({
      title: 'Output Management',
      template: './src/index.html'
    }),
  ],
  optimization: { minimizer: [new TerserPlugin()] },
});