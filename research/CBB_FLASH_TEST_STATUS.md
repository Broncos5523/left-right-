# CBB Scoring Flash — Regression Results

Run UTC: 2026-12-07T18:07:59.660Z
Test status: **FAIL**
Node tests passed: unknown
Node tests failed: unknown

Live ESPN summary check: ok
Real-event PBP shot attempts: 136
Real-event shots with X/Y: 136
Real-event shots with shooter IDs: 136

The code tests cover: locked NBA SVG parity, CBB live team matching, three-pointers (8 seconds), twos (6 seconds), first-load baseline, no duplicate flash, 30-second broadcast delay, unassigned-player skipping, missing coordinates, and NHL regressions.
Live output uses the college ESPN game summary. This is not a physical Fire TV acceptance test.

## Test log excerpt
```
rd-break:normal;line-height:1.12;padding-right:7px;letter-spacing:-.4px}.stats{border-left:2px solid var(--accent);padding-left:8px;display:grid;grid-template-columns:repeat(3,1fr);gap:3px;text-align:center}.stats small{display:block;color:#bbb;font-size:clamp(10px,2.5vw,14px)}.stats b{font-size:clamp(20px,6vw,36px)}.note{display:none!important;color:#aeb3bd;font-size:13px;line-height:1.5;margin-top:22px}.diamond{width:75%;aspect-ratio:1;margin:35px auto;border:2px solid var(--accent);transform:rotate(45deg);display:grid;place-items:center}.diamond span{transform:rotate(-45deg);text-align:center}.placeholder{border-bottom:1px solid #666;padding:16px 0;color:#bbb} \n/* Broadcast scoreboard: scale the actual content to fill the width, not the empty score column. */\n.header{display:grid;grid-template-columns:30% 26% 44%;align-items:center;column-gap:0;min-height:0;padding-bottom:10px}\n.header .logo-group{grid-column:1;grid-row:1;width:100%;max-width:none;justify-self:start}\n.header .logo-wrap{width:100%;min-height:0}\n.header .logo-group .logo{max-width:none;width:96%;height:auto;object-fit:contain}\n.header .team{grid-column:2;grid-row:1;display:flex;align-items:center;justify-content:center;flex:none;min-width:0;padding:0}\n.header .team-abbr{font-size:clamp(46px,12.4vw,74px);letter-spacing:-.04em;line-height:.96}\n.header .score{grid-column:3;grid-row:1;flex:none;justify-self:end;align-self:center;font-size:clamp(96px,29vw,152px);line-height:.90;letter-spacing:-.04em;text-align:right;white-space:nowrap;padding:0 clamp(5px,1.4vw,12px) 0 0;min-width:0}\n.header .score.triple{font-size:clamp(78px,23vw,124px)}\n.header.right-side{grid-template-columns:44% 26% 30%}\n.header.right-side .logo-group{grid-column:3;justify-self:end}\n.header.right-side .team{grid-column:2;align-items:center;padding:0}\n.header.right-side .score{grid-column:1;justify-self:start;text-align:left;padding:0 0 0 clamp(5px,1.4vw,12px)}\n/* Full-height portrait TV iframe: avoid the phone-only 540px width cap without changing approved component positions. */\n@media (orientation:portrait) and (min-width:541px){main{max-width:none}}\n\n/* LEFT/RIGHT FIRE TV PORTRAIT FILL — November 2026\n   Applied only for ?tv=1 on the two rotated Fire TV receiver iframes.\n   Let the existing five-, six-, or four-row layout divide the available\n   vertical space without touching score layouts, board feeds, or phone previews.\n   Original header grid and approved team colors remain intact. */\nhtml[data-tv-board="true"],\nhtml[data-tv-board="true"] body {height:100%;overflow:hidden}\nhtml[data-tv-board="true"] main {\n  box-sizing:border-box;\n  display:flex;\n  flex-direction:column;\n  width:100%;\n  max-width:none;\n  height:100vh;\n  min-height:100vh;\n  margin:0 auto;\n  padding:1.35vh 2.35vw 1.45vh;\n  overflow:hidden;\n}\nhtml[data-tv-board="true"] .header {flex:0 0 auto;min-width:0;padding-bottom:.8vh}\nhtml[data-tv-board="true"] .band {\n  flex:0 0 auto;\n  margin:.7vh 0 .1vh;\n  padding:.48vh 0;\n  font-size:clamp(25px,3.8vh,45px);\n}\nhtml[data-tv-board="true"] .mlb-game-state {flex:0 0 auto}\nhtml[data-tv-board="true"] .row {\n  flex:1 1 0;\n  min-height:0;\n  height:auto;\n  overflow:hidden;\n  align-items:center;\n}\nhtml[data-tv-board="true"] .portrait {\n  height:100%;\n  min-height:0;\n  display:grid;\n  align-items:center;\n  justify-items:center;\n}\nhtml[data-tv-board="true"] .portrait img {\n  height:12.2vh!important;\n  max-height:88%!important;\n  max-width:100%!important;\n  width:auto;\n  object-fit:contain;\n}\nhtml[data-tv-board="true"] .player {\n  font-size:clamp(16px,2.55vh,30px)!important;\n  line-height:1.1;\n  overflow-wrap:break-word;\n  word-break:normal;\n  padding-right:clamp(5px,.9vw,10px);\n}\nhtml[data-tv-board="true"] .stats {padding-left:clamp(7px,1.1vw,13px);gap:3px}\nhtml[data-tv-board="true"] .stats small {font-size:clamp(12px,1.65vh,19px);line-height:1.15}\nhtml[data-tv-board="true"] .stats b {font-size:clamp(23px,3.9vh,46px);line-height:1.12}\nhtml[data-tv-board="true"] .mlb-role {font-size:clamp(11px,1.35vh,16px)}\n</style></head><body><main id="app"></main><script>\nconst p=new URLSearchParams(location.search),sport=p.get('sport')||'nba',team=p.get('team')||'Team awaiting assignment';\n/* Isolated full-height styling for mounted LEFT/RIGHT Fire TVs; no change to browser/phone previews. */\ndocument.documentElement.dataset.tvBoard=p.get('tv')==='1'?'true':'false';\nconst conf={nba:['ON COURT',5,'#00a65a',['PTS','REB','AST']],wnba:['ON COURT',5,'#ed174b',['PTS','REB','AST']],cbb:['ON COURT',5,'#cc0033',['PTS','REB','AST']],nhl:['ON ICE',6,'#ffb81c',['G','A','+/-']],nfl:['ON FIELD',6,'#fb4f14',['YDS','ATT','TD']],cfb:['ON FIELD',6,'#cc0033',['YDS','ATT','TD']],mlb:['AT THE PLATE',4,'#bd3039',['H','AB','HR']]}[sport]||['TEAM BOARD',5,'#777',['—','—','—']];\nconst sidePosition=p.get('side')==='right'?'right':'left';const app=document.getElementById('app');\n\n/*\n  LOCKED TEAM COLOR STANDARD — all seven LEFT RIGHT production leagues.\n  Applies only to existing CSS --accent; player layout, data and selection rules stay intact.\n  1. ESPN primary if readable on black; 2. ESPN alternate; 3. verified club fallback.\n  4. Brighten the selected team's own color if necessary; otherwise neutral silver.\n*/\nconst APPROVED_TEAM_ACCENTS=Object.freeze({\n 'denver broncos':'#FB4F14',\n 'boston celtics':'#007A33',\n 'boston bruins':'#FFB81C',\n 'boston red sox':'#BD3039',\n 'indiana fever':'#E03A3E',\n 'arizona wildcats':'#AB0520',\n 'indiana pacers':'#FDBB30'\n});\nfunction normalizeAccent(value){\n if(typeof value!=='string')return null;\n let hex=value.trim().replace(/^#/,'');\n if(/^[0-9a-f]{3}$/i.test(hex))hex=hex.split('').map(x=>x+x).join('');\n return /^[0-9a-f]{6}$/i.test(hex)?'#'+hex.toUpperCase():null;\n}\nfunction accentContrast(hex){\n const vals=[1,3,5].map(i=>{\n  const v=parseInt(hex.slice(i,i+2),16)/255;\n  return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);\n });\n return (vals[0]*.2126+vals[1]*.7152+vals[2]*.0722+.05)/.05;\n}\nfunction lightenedAccent(hex){\n for(let part=1;part<=14;part++){\n  const mix=part*.04;\n  const rgb=[1,3,5].map(i=>{\n   const n=parseInt(hex.slice(i,i+2),16);\n   return Math.round(n+(255-n)*mix).toString(16).padStart(2,'0');\n  });\n  const candidate='#'+rgb.join('').toUpperCase();\n  if(accentContrast(candidate)>=3.5)return candidate;\n }\n return '#AEB8C5';\n}\nfunction teamAccent(data){\n const t=data||{};\n const key=String(t.displayName||t.name||team).trim().toLowerCase();\n const primary=normalizeAccent(t.color);\n const alternate=normalizeAccent(t.alternateColor);\n const official=normalizeAccent(APPROVED_TEAM_ACCENTS[key]);\n if(primary&&accentContrast(primary)>=3.5)return primary;\n if(alternate&&accentContrast(alternate)>=3.5)return alternate;\n if(official&&accen`... 9225 more characters,
    operator: 'strictEqual',
    diff: 'simple'
  }

test at tests/nhl-active-six-live.mjs:10:1
✖ production and approved preview use identical six-row NHL engine without touching layout (8.440182ms)
  AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
  
    assert.ok(prod.includes(chosenTag))
  
      at TestContext.<anonymous> (file:///home/runner/work/left-right-/left-right-/tests/nhl-active-six-live.mjs:12:9)
      at Test.runInAsyncScope (node:async_hooks:227:14)
      at Test.run (node:internal/test_runner/test:1402:25)
      at Test.start (node:internal/test_runner/test:1262:17)
      at startSubtestAfterBootstrap (node:internal/test_runner/harness:387:17) {
    generatedMessage: true,
    code: 'ERR_ASSERTION',
    actual: false,
    expected: true,
    operator: '==',
    diff: 'simple'
  }

test at tests/nhl-active-six-live.mjs:78:1
✖ six real IDs sort C/F/D/G and update when the live NHL lineup changes (34.731201ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  
  5000 !== 10000
  
      at TestContext.<anonymous> (file:///home/runner/work/left-right-/left-right-/tests/nhl-active-six-live.mjs:81:9)
      at async Test.run (node:internal/test_runner/test:1409:7)
      at async Test.processPendingSubtests (node:internal/test_runner/test:974:7) {
    generatedMessage: true,
    code: 'ERR_ASSERTION',
    actual: 5000,
    expected: 10000,
    operator: 'strictEqual',
    diff: 'simple'
  }

test at tests/nhl-active-six-live.mjs:134:1
✖ 30-second NHL broadcast sync holds live score and line changes without slowing fetch checks (1.297334ms)
  AssertionError [ERR_ASSERTION]: feed continues checking every 10 seconds
  
  5000 !== 10000
  
      at TestContext.<anonymous> (file:///home/runner/work/left-right-/left-right-/tests/nhl-active-six-live.mjs:137:9)
      at async Test.run (node:internal/test_runner/test:1409:7)
      at async Test.processPendingSubtests (node:internal/test_runner/test:974:7) {
    generatedMessage: false,
    code: 'ERR_ASSERTION',
    actual: 5000,
    expected: 10000,
    operator: 'strictEqual',
    diff: 'simple'
  }

```
