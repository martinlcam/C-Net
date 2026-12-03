// onnxruntime-node 1.17 ships without its type files; its API is onnxruntime-common's.
declare module "onnxruntime-node" {
  export * from "onnxruntime-common"
}
