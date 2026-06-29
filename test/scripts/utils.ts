export const GREEN = '\x1b[32m';
export const RED = '\x1b[31m';
export const YELLOW = '\x1b[33m';
export const CYAN = '\x1b[36m';
export const RESET = '\x1b[0m';

let failures = 0;
let passes = 0;

export function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ${GREEN}✓ [PASS]${RESET} ${message}`);
    passes++;
  } else {
    console.log(`  ${RED}✗ [FAIL]${RESET} ${message}`);
    failures++;
  }
}

export function getStats() {
  return { passes, failures };
}

export function resetStats() {
  passes = 0;
  failures = 0;
}
