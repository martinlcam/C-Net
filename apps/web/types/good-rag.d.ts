declare module "good-rag" {
  type GoodRagApi = {
    /** Sets the paragraph now and again whenever its width changes; returns the way to stop. */
    register: (el: HTMLElement, name: string | null, settings: object, kind: string) => () => void
  }
  const api: GoodRagApi
  export default api
}
