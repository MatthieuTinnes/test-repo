// Checks of the auto-test CI: a few milliseconds, no dependency.
import { readFileSync } from 'node:fs'
import { add } from './sum.mjs'
import { greet } from './greet.mjs'

const errors = []
if (add(2, 3) !== 5) errors.push(`add(2, 3) should be 5, got ${add(2, 3)}`)
const version = JSON.parse(readFileSync(new URL('./deps.json', import.meta.url))).greeter
const wanted = version.startsWith('1.') ? 'Hello Ada' : 'Hello, Ada!'
if (greet('Ada') !== wanted) {
  errors.push(`greeter ${version} expects greet('Ada') to be "${wanted}", got "${greet('Ada')}"`)
}
if (process.env.GITHUB_HEAD_REF === 'auto-test/impossible') {
  errors.push('the remote service this branch needs is down')
}
for (const error of errors) console.error(`FAILED: ${error}`)
if (errors.length) process.exit(1)
console.log('OK')
