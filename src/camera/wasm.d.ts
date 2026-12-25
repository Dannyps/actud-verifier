/** Webpack copies these files to the build and imports their address. */
declare module "*.wasm" {
  const url: string;
  export default url;
}
