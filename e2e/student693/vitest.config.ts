import original from '../../vitest.config'
import path from 'node:path'

// Node 26 on Windows resolves the relative setup path one directory above this worktree.
export default {...original, test:{...original.test,setupFiles:[path.resolve(__dirname,'../../src/test/setup.ts')]}}
