# CBB Scoring Flash — Regression Results

Run UTC: 2026-12-10T05:05:33.965Z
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
xt.<anonymous> (file:///home/runner/work/left-right-/left-right-/tests/nba-scoring-flash-live.mjs:163:9)
      at Test.runInAsyncScope (node:async_hooks:227:14)
      at Test.run (node:internal/test_runner/test:1402:25)
      at Test.processPendingSubtests (node:internal/test_runner/test:974:18)
      at Test.postRun (node:internal/test_runner/test:1542:19)
      at Test.run (node:internal/test_runner/test:1467:12)
      at async Test.processPendingSubtests (node:internal/test_runner/test:974:7) {
    generatedMessage: true,
    code: 'ERR_ASSERTION',
    actual: `<!doctype html>\n<html lang="en" data-rotation="cw" data-board-mode="idle"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>LEFT RIGHT | LEFT TV</title>\n<style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#080c14;color:white;font-family:Arial,sans-serif}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}.fallback{position:absolute;inset:0;display:grid;place-content:center;text-align:center;background:#080c14;padding:20px}.fallback h1{font-size:8vw;margin:0}.fallback p{color:#b4c2d7}.hidden{display:none!important}\n /* Silk reports native landscape coordinates when this TV is mounted vertically.\n    Only player boards rotate; external Upcoming and Live board modes retain their behavior. */\n @media (orientation:landscape){\n html[data-rotation="cw"][data-board-mode="team"] iframe,\n html[data-rotation="ccw"][data-board-mode="team"] iframe,\n html[data-rotation="cw"] .fallback,\n html[data-rotation="ccw"] .fallback{inset:auto;left:50%;top:50%;width:100vh;height:100vw;transform-origin:center center}\n html[data-rotation="cw"][data-board-mode="team"] iframe,\n html[data-rotation="cw"] .fallback{transform:translate(-50%,-50%) rotate(90deg)}\n html[data-rotation="ccw"][data-board-mode="team"] iframe,\n html[data-rotation="ccw"] .fallback{transform:translate(-50%,-50%) rotate(-90deg)}\n }</style></head><body>\n<div id="fallback" class="fallback"><h1>LEFT TV</h1><p>MAN CAVE SPORTS BOOK · Player ready</p><p>Waiting for remote control setup</p></div><iframe id="board" class="hidden" title="Sports board" allowfullscreen></iframe>\n<script>\nconst board=document.getElementById('board'),fallback=document.getElementById('fallback');\nconst urls={\n upcoming:'https://caveup.pages.dev/',\n live:'https://testcave.pages.dev/',\n wrestling:'https://broncos5523.github.io/Inside-the-squared-circle/staging/?view=tv&mode=active&rotate=none',\n rotation:'https://man-cave-28-page.broncos5523.workers.dev/staging/player.html?rotate=off',\n gta6:'./gta-vi-wing-fullscreen.html?side=left&v=fullbleed2',\n 'gta-neon':'./gta-showcase-scene.html?scene=neon&v=1',\n 'gta-street':'./gta-showcase-scene.html?scene=street&v=1',\n 'gta-crew':'./gta-showcase-scene.html?scene=crew&v=1',\n 'gta-firefight':'./gta-showcase-scene.html?scene=firefight&v=1',\n 'gta-gallery':'./gta-vi-gallery.html?mode=random&seconds=7&v=20261129-fill1'\n};\nfunction display(value){const url=urls[value];document.documentElement.dataset.boardMode=(['wrestling','rotation','gta6','gta-neon','gta-street','gta-crew','gta-firefight'].includes(value))?'team':url?'other':'idle';if(!url){board.classList.add('hidden');fallback.classList.remove('hidden');board.removeAttribute('src');return}if(board.getAttribute('src')!==url)board.setAttribute('src',url);board.classList.remove('hidden');fallback.classList.add('hidden')}\nconst params=new URLSearchParams(location.search);const rotate=params.get('rotate');if(['cw','ccw','off'].includes(rotate))document.documentElement.dataset.rotation=rotate;display(params.get('board')||'');\n</script><script type="module">\nimport {db,auth,ref,onValue,signInAnonymously} from './firebase.js';\nimport {legendsPlayerURL} from './broncos-legends-shared.js?v=20261208-1';\nconst fallback=document.getElementById('fallback');\ntry{await signInAnonymously(auth);onValue(ref(db,'screens/left'),snapshot=>{const value=snapshot.val();if(Number.isFinite(value?.liveSync)){window.ManCaveSyncSeconds=value.liveSync;window.ManCaveSync?.configure(value.liveSync);try{document.getElementById('board').contentWindow.dispatchEvent(new Event('mancave-live-sync'))}catch(e){}window.dispatchEvent(new Event('mancave-live-sync'));}window.ManCaveNHLConfig=value?.nhlGoalFX||null;window.dispatchEvent(new Event('mancave-nhl-fx-config'));window.ManCaveTDConfig=value?.touchdownFX||null;window.dispatchEvent(new Event('mancave-td-config'));if(!value)return;if(value.type==='broncos-legends'){const target=legendsPlayerURL(value,'left');document.documentElement.dataset.boardMode='team';if(board.getAttribute('src')!==target)board.setAttribute('src',target);board.classList.remove('hidden');fallback.classList.add('hidden');}else if(value.type==='gta-gallery'){const photo=Number.isInteger(Number(value.photo))?Math.max(1,Math.min(19,Number(value.photo))):1;const mode=value.view==='static'?'static':'random';const target='./gta-vi-gallery.html?mode='+mode+'&photo='+photo+'&v=20261129-fill1';document.documentElement.dataset.boardMode='team';if(board.getAttribute('src')!==target)board.setAttribute('src',target);board.classList.remove('hidden');fallback.classList.add('hidden');}else if(['upcoming','live','wrestling','rotation','gta6','gta-neon','gta-street','gta-crew','gta-firefight'].includes(value.type))display(value.type);else if(value.type==='team' && value.team){const sport=(value.game||'').split('-')[0];const basketball=['nba','cbb','ncaab'].includes(sport.toLowerCase());const target=(basketball?'./team-board-basketball-fx-v1-test.html':'./team-board.html')+'?sport='+encodeURIComponent(sport.toLowerCase()==='ncaab'?'cbb':sport)+'&team='+encodeURIComponent(value.team)+'&eventId='+encodeURIComponent(value.eventId||'')+'&side=left&tv=1&broadcastDelay='+encodeURIComponent(value.broadcastDelay??0)+'&build=cfb-possession-v4&assignment='+encodeURIComponent(value.updatedAt||'');document.documentElement.dataset.boardMode='team';if(board.getAttribute('src')!==target)board.setAttribute('src',target);board.classList.remove('hidden');fallback.classList.add('hidden');}else{display(null);fallback.querySelector('h1').textContent='Awaiting assignment';fallback.querySelectorAll('p')[1].textContent='No supported board selected';}},error=>{fallback.querySelectorAll('p')[1].textContent='Remote connection: '+error.code})}catch(error){fallback.querySelectorAll('p')[1].textContent='Authentication setup required'}\n</script><script src="./live-sync-v1.js?v=1"></script><script defer src="./touchdown-fx-v1.js?v=football-turnovers-20261210"></script><script defer src="./nhl-goal-fx-v1.js?v=20261210-special-goals"></script><script defer src="./game-day-fx-live-v1.js?v=20261210-turnovers"></script></body></html>\n\n`,
    expected: /\.\/team-board\.html\?sport=/,
    operator: 'match',
    diff: 'simple'
  }

test at tests/nhl-active-six-live.mjs:10:1
✖ production and approved preview use identical six-row NHL engine without touching layout (25.939829ms)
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
✖ six real IDs sort C/F/D/G and update when the live NHL lineup changes (22.667691ms)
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
✖ 30-second NHL broadcast sync holds live score and line changes without slowing fetch checks (0.971779ms)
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
