export const supabase = new Proxy({}, { get() { throw new Error('The mockup has no backend.') } }) as never
export const parseMermaidToExcalidraw = async () => ({ elements: [], files: {} })
export default {}
