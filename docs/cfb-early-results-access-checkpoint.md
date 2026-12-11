# Early college football acquisition access checkpoint

- AIDb CSV acquisition run 48704818532 returned HTTP 402 Payment Required on the first request. No records imported, no payments authorized. Do not retry by circumventing the payment requirement.
- OpenCFB (https://github.com/howardchung/opencfb) has scripts/jhowell.csv (6,895,969 bytes). No explicit repository license found. James Howell's original site is copyrighted; seek permission to reuse the compiled score data. Source notes: https://jhowell.net/cf/scores/notes.htm .
- https://github.com/srm038/cfbelo has ~76,000 games, excludes non-top-division opponents, and has no explicit license. Do not promote the compilation without reviewing upstream terms and obtaining appropriate permission.
- CollegeFootballData documents game coverage since 1869, but its terms restrict bulk downloads. Do not use a free API key to bypass those terms.
- College Football Belt (https://collegefootballbelt.com/data.html) expressly licenses its derived lineage CC BY 4.0, credits underlying CFBD score data and supplies unauthenticated JSON endpoints. A separate staging workflow imports its unofficial lineage, not a comprehensive results database or official title claims.

Possible outreach, not sent:
To cfootball@jhowell.net
Subject: Permission to use historical college football scores

Hello James,

I'm building a free personal sports history encyclopedia and would like to use factual college football game results from your historical scores research, with prominent credit and a link to your site. Is there a downloadable machine-readable version you would permit me to import and display? I would preserve disputed-result flags, avoid reproducing your commentary, and respect any restrictions you specify.

Thank you for your work preserving college football history.
