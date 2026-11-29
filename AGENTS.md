# Rules for contributors and AI coding agents

1. Never add a numeric default (emission factor, reduction rate, cost, saving, subsidy rate) without a primary source URL and version in the data file.
2. Never add code that sends user input off the device (no analytics, trackers, remote logging, or server calls with user data).
3. Keep `src/core` dependency-free and covered by `node:test` tests; run `npm test` and `npm run typecheck` before committing.
4. Korean UI copy: noun-form headings without trailing periods, 합니다체 body, no imperatives in buttons or text, no slogans.
5. Do not reuse code, data, or text from other organisations' private repositories.
