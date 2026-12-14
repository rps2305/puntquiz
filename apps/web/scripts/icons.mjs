// The icons live once in assets/favicon. The Docker build copies them itself; this covers a build or dev server outside Docker.
import { cpSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const from = fileURLToPath(new URL('../../../assets/favicon', import.meta.url))
const to = fileURLToPath(new URL('../public/icons', import.meta.url))
if (existsSync(from) && !existsSync(to)) cpSync(from, to, { recursive: true })
