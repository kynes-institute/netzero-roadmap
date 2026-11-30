# Security / 보안 정책

## Scope

The web app is a static site: it has no backend, no accounts and no server-side storage, and it sends no user input over the network. Inputs are kept in the browser's local storage and in files the user saves. A service worker caches the app's own static files for offline use. The built page carries a Content Security Policy (`default-src 'self'`, `script-src 'self'`, `connect-src 'self'`, no inline scripts) and `referrer` = `no-referrer`, so the browser itself blocks requests to other origins. Work files loaded by the user are type-checked field by field before use, and CSV cells that a spreadsheet would read as formulas are prefixed with an apostrophe. The CLI and the local MCP server (`cli/`) read only this repository's data files and the input given to them, and open no network connections.

Relevant reports include, for example: a way to make the app or the MCP server send data to another origin; script injection through imported work files, verification packages, ENCORE files or questionnaire exports (CSV/XLSX formula injection); a calculation that a crafted verification package can make appear verified when it is not; or a supply-chain issue in a dependency.

## Reporting

Please report vulnerabilities privately to **j.park@kynes.institute** rather than in a public issue, with steps to reproduce. We aim to acknowledge reports within five working days. There is no bug bounty.

## Supported versions

The latest release and the `main` branch.

---

이 앱은 서버 없이 브라우저에서만 동작하며 사용자 데이터를 전송하지 않습니다. 보안 취약점은 공개 이슈 대신 j.park@kynes.institute 로 알려 주시면 확인 후 회신합니다.
