// good-rag counts 192.168.* and 10.* as local, so without this guard the panel would show on the
// production build when the site is opened by LAN IP. It only marks; nothing is set until Fix is clicked.
if (process.env.NODE_ENV === "development") {
  import("good-rag/dev")
}
