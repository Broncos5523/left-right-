#!/usr/bin/env python3
"""Import attributed factual season tables from selected historical athlete articles.
No biographies or copyrighted prose copied; retain reported table fields and source context.
Do not join to other providers by name or sum rates/duplicate split seasons.
"""
import concurrent.futures, hashlib, json, pathlib, re, time, urllib.parse, urllib.request
from bs4 import BeautifulSoup
GROUPS={
'NFL / AFL / AAFC': ['John Elway','Dan Marino','Joe Montana','Johnny Unitas','Bart Starr','Otto Graham','Sammy Baugh','Y. A. Tittle','Fran Tarkenton','Roger Staubach','Terry Bradshaw','Joe Namath','Ken Stabler','Len Dawson','Jim Kelly','Warren Moon','Steve Young','Troy Aikman','Jim Brown','Walter Payton','Barry Sanders','Eric Dickerson','Gale Sayers','O. J. Simpson','Earl Campbell','Tony Dorsett','Marcus Allen','Thurman Thomas','Terrell Davis','Jerry Rice','Steve Largent','Don Hutson','Lance Alworth','Fred Biletnikoff','Shannon Sharpe','Art Monk','Paul Warfield','Randy Gradishar','Karl Mecklenburg','Steve Atwater','Lawrence Taylor','Reggie White','Bruce Smith','Deacon Jones','Dick Butkus','Jack Lambert','Ronnie Lott','Mike Haynes','Frank Tripucka','Lionel Taylor','Floyd Little'],
'ABA / NBA': ['Julius Erving','Artis Gilmore','Rick Barry','Dan Issel','George Gervin','Moses Malone','David Thompson (basketball)','Connie Hawkins','Louie Dampier','Mel Daniels','Roger Brown (basketball, born 1942)','Spencer Haywood','Billy Cunningham','Maurice Lucas','George McGinnis','Bob Netolicky','James Silas','Bobby Jones (basketball, born 1951)','Larry Kenon','Caldwell Jones','Swenn Nater','Don Buse','Freddie Lewis'],
'College basketball': ['Kareem Abdul-Jabbar','Bill Walton','Pete Maravich','Oscar Robertson','Bill Russell','Wilt Chamberlain','Larry Bird','Magic Johnson','Christian Laettner','Ralph Sampson','Patrick Ewing','David Robinson','Tim Duncan','Danny Manning','Sean Elliott','Mike Bibby','Jason Terry','Steve Kerr'],
'College football': ['Herschel Walker','Archie Griffin','Bo Jackson','Tony Dorsett','Barry Sanders','Earl Campbell','Jim Brown','Roger Staubach','Doug Flutie','Desmond Howard','Charles Woodson','Ricky Williams','Tommie Frazier','Peyton Manning','John Elway','Tim Tebow','Reggie Bush']
}
# Expanded historical targets, especially pre-1999 pro football and pre-2004 college.
GROUPS['NFL / AFL / AAFC'] += ['Jim Thorpe','Bronko Nagurski','Red Grange','Sid Luckman','Bob Waterfield','Bobby Layne','Norm Van Brocklin','Yale Lary','Doak Walker','Hugh McElhenny','Marion Motley','Joe Perry (American football)','John Henry Johnson','Lenny Moore','Jim Taylor (fullback)','Paul Hornung','Charley Trippi','Elroy Hirsch','Tom Fears','Raymond Berry','Dante Lavelli','Mac Speedie','Pete Pihos','Billy Howton','Charley Taylor','Don Maynard','Bob Hayes','Cliff Branch','Charlie Joiner','Drew Pearson (American football)','Harold Carmichael','John Stallworth','Lynn Swann','James Lofton','Cris Carter','Tim Brown (American football)','Andre Reed','Sterling Sharpe','Rod Smith (wide receiver)','Ed McCaffrey','Rick Upchurch','Haven Moses','Riley Odoms','Craig Morton','Steve DeBerg','Jim Zorn','Phil Simms','Boomer Esiason','Randall Cunningham','Dave Krieg','Doug Williams (quarterback)','Mark Rypien','Rich Gannon','Kenny Anderson (quarterback)','John Brodie','Roman Gabriel','Daryle Lamonica','Jack Kemp','John Hadl','Tobin Rote','Charley Johnson','Steve Grogan','Jim Hart (American football)','Jim Plunkett','Vinny Testaverde','Bernie Kosar','Herman Moore','Andre Rison','Irving Fryar','Henry Ellard','Gary Clark (American football)','Earnest Byner','Roger Craig (American football)','Ricky Watters','Curtis Martin','Jerome Bettis','Eddie George','Jamal Anderson','Christian Okoye','Larry Csonka','Jim Kiick','Mercury Morris','Chuck Foreman','Billy Sims','Joe Washington','Ottis Anderson','James Brooks (American football)','John Riggins','Herschel Walker','Ken Houston','Mel Blount','Lester Hayes','Rod Woodson','Aeneas Williams','Derrick Thomas','Kevin Greene','Leslie O\'Neal','Rickey Jackson','Andre Tippett','Cornelius Bennett','Karl Mecklenburg','Tom Jackson (American football)','Dennis Smith (American football)','Louis Wright','Simon Fletcher','Karl Kassulke','Rich Jackson (American football)']
GROUPS['ABA / NBA'] += ['Swen Nater','Mack Calvin','Charlie Scott (basketball)','Warren Jabali','Willie Wise','Jimmy Jones (basketball)','Zelmo Beaty','Red Robbins','Steve Jones (basketball)','John Beasley (basketball)','John Brisker','Wayne Hightower','Darnell Hillman','George Carter (basketball)','Mike Lewis (basketball)','Larry Jones (basketball)','Bob Verga','Rich Jones (basketball)','Manny Leaks','Dave Robisch','Fatty Taylor','Steve Mix','Bobby Warren','Tom Owens (basketball)','Jim Eakins','Chuck Williams (basketball)']
GROUPS['ABA / NBA'].remove('Swenn Nater')
GROUPS['College basketball'] += ['David Thompson (basketball)','Elvin Hayes','Wes Unseld','Jerry West','Elgin Baylor','Rick Barry','Julius Erving','Bob Cousy','Isiah Thomas','Michael Jordan','James Worthy','Sam Perkins','Grant Hill','Chris Webber','Juwan Howard','Jalen Rose','Antawn Jamison','Vince Carter','Shane Battier','Jay Williams (basketball)','Allen Iverson','Ray Allen','Paul Pierce','Jason Kidd','Gary Payton','Reggie Miller','Clyde Drexler','Hakeem Olajuwon','Carmelo Anthony','Richard Jefferson','Gilbert Arenas','Channing Frye','Damon Stoudamire','Khalid Reeves','Salim Stoudamire']
GROUPS['College football'] += ['Tony Dorsett','Eddie George','Ron Dayne','Rashaan Salaam','Ricky Williams','Desmond Howard','Ty Detmer','Gino Torretta','Danny Wuerffel','Charlie Ward','Chris Weinke','Eric Crouch','Carson Palmer','Jason White (American football)','Matt Leinart','Vince Young','Adrian Peterson','Marshall Faulk','LaDainian Tomlinson','Randy Moss','Tim Brown (American football)','Raghib Ismail','Peter Warrick','Troy Aikman','Jim McMahon','Steve Young','Andre Ware','David Klingler','Major Harris (American football)','Michael Vick','Donovan McNabb','Daunte Culpepper','Drew Brees','Philip Rivers','Darren Sproles','Larry Fitzgerald','Calvin Johnson','Robert Griffin III']
GROUPS["NFL / AFL / AAFC"] += ["Benny Friedman","Dutch Clark","Cliff Battles","Tuffy Leemans","Ace Parker","Cecil Isbell","Arnie Herber","Johnny Blood","Ernie Nevers","Ken Strong","Al Blozis","Mel Hein","Cal Hubbard","Turk Edwards","George McAfee","Steve Van Buren","Bill Dudley","Tony Canadeo","Clarke Hinkle","Joe Stydahar","Alex Wojciechowicz","Bulldog Turner","Dan Fortmann","Walt Kiesling","Pete Henry","George Trafton","Ed Healey","Mike Michalske","Link Lyman","Ernie Stautner","Leo Nomellini","Gino Marchetti","Doug Atkins","Art Donovan","Chuck Bednarik","Joe Schmidt (American football)","Sam Huff","Ray Nitschke","Bill George (American football)","Willie Lanier","Bobby Bell","Nick Buoniconti","Dave Robinson (American football)","Willie Brown (American football)","Herb Adderley","Lem Barney","Dick Lane (American football)","Emlen Tunnell","Jack Christiansen","Larry Wilson (American football)","Paul Krause","Willie Wood (American football)","Bobby Dillon","Donnie Shell","Cliff Harris","Charlie Waters","Jake Scott (American football)","Dick Anderson","Jim Nance","Cookie Gilchrist","Abner Haynes","Clem Daniels","Curtis McClinton","Paul Lowe","Keith Lincoln","Billy Cannon","Bo Roberson","Art Powell (wide receiver)","Dave Parks","Otis Taylor (American football)","Gary Collins (American football)","Wes Chandler","John Jefferson (American football)","Stanley Morgan","Mark Clayton (American football, born 1961)","Mark Duper","Wesley Walker","Roy Green","Isaac Curtis","Alfred Jenkins","Drew Hill","Anthony Carter (American football)","Eric Martin (wide receiver)","Tim McGee","Mike Quick","Gary Garrison","John Gilliam","Ahmad Rashad","Sammy White (American football)","Billy Johnson (American football)","Mel Gray (wide receiver)","Mel Gray (return specialist)","Vai Sikahema","Brian Mitchell (running back)","Eric Metcalf","Steve Tasker","Morten Andersen","Jan Stenerud","George Blanda","Lou Groza","Jim Bakken","Garo Yepremian","Nick Lowery","Gary Anderson (placekicker)","Matt Bahr","Chris Bahr","Jason Elam","Ray Guy","Reggie Roby","Sean Landeta","Jerrel Wilson","Dave Jennings (American football)","Pat McInally","Don Chandler","Craig Colquitt","Rick Tuten","Rohn Stark","Darren Bennett (football player)","Mark Moseley","Fred Cox","Jim Turner (placekicker)","Rich Karlis","David Treadwell"]
GROUPS["ABA / NBA"] += ["Donnie Freeman","Bob Verga","Larry Brown (basketball)","Doug Moe","Larry Miller (basketball)","Ron Boone","Charlie Williams (basketball)","Darel Carrier","John Roche (basketball)","Mike Gale","Dave Cowens","Bob McAdoo","Walt Frazier","Earl Monroe","Willis Reed","Nate Archibald","Dave Bing","Hal Greer","Sam Jones (basketball, born 1933)","John Havlicek","Nate Thurmond","Walt Bellamy","Bob Pettit","George Mikan","Dolph Schayes","Paul Arizin","Neil Johnston","Bob Davies (basketball)","Ed Macauley","Slater Martin","Tom Gola","Cliff Hagan","Bill Sharman","Bob Cousy","Vern Mikkelsen","Clyde Lovellette","Richie Guerin","Guy Rodgers","Bailey Howell","Jack Twyman","Tom Heinsohn","K. C. Jones","Jerry Lucas","Dave DeBusschere","Bill Bradley","Jo Jo White","Gail Goodrich","Bob Lanier","Bob Love","Chet Walker","Bob Kauffman","Marques Johnson","Sidney Moncrief","Adrian Dantley","Alex English","Bernard King","Walter Davis (basketball)","Fat Lever"]
GROUPS["College football"] += ["Doc Blanchard","Glenn Davis (halfback)","Johnny Lujack","Doak Walker","Vic Janowicz","Dick Kazmaier","Billy Vessels","John Lattner","Alan Ameche","Howard Cassady","Paul Hornung","John David Crow","Pete Dawkins","Billy Cannon","Joe Bellino","Ernie Davis","Terry Baker","John Huarte","Mike Garrett","Steve Spurrier","Gary Beban","O. J. Simpson","Steve Owens (American football)","Jim Plunkett","Pat Sullivan (American football)","Johnny Rodgers","John Cappelletti","Billy Sims","Charles White (American football)","George Rogers (American football)","Mike Rozier"]
GROUPS["College basketball"] += ["Bill Bradley","Jerry Lucas","Bob Pettit","Tom Gola","Paul Arizin","Clyde Lovellette","Dick Groat","Frank Selvy","Art Heyman","Cazzie Russell","Rick Mount","Calvin Murphy","Austin Carr","Dan Issel","Sidney Wicks","Henry Bibby","Tom McMillen","Len Elmore","Phil Ford (basketball)","Kent Benson","Scott May","Adrian Dantley","Marques Johnson","Mark Aguirre","Terry Cummings","Wayman Tisdale","Chris Mullin","Len Bias","Hersey Hawkins","Lionel Simmons","Larry Johnson (basketball)","Calbert Cheaney","Glenn Robinson","Ed O’Bannon","Marcus Camby","Elton Brand","Kenyon Martin","T. J. Ford","Jameer Nelson","Andrew Bogut","J. J. Redick"]
GROUPS={g:list(dict.fromkeys(ts)) for g,ts in GROUPS.items()}
# Existing validated snapshots are reused; new or previously unavailable targets only.
URL='https://en.wikipedia.org/wiki/'
LICENSE='https://creativecommons.org/licenses/by-sa/4.0/'
ROOT=pathlib.Path('historical-data/selected-careers')
YEAR=re.compile(r'^(?:18|19|20)\d{2}(?:\s*[–—-]\s*\d{2,4})?(?:\s*[*†‡#]+)?$')
TOTAL=re.compile(r'^(?:career(?: totals?)?|totals?|ABA(?: career)?|NBA(?: career)?|combined|ABA and NBA|ABA/NBA)$',re.I)
def clean(el):return re.sub(r'\s+',' ',el.get_text(' ',strip=True)).strip()
def grid(table):
    occupied={};out=[]
    for i,tr in enumerate(table.find_all('tr')):
        if tr.find_parent('table') is not table:continue
        j=0
        for el in tr.find_all(['th','td'],recursive=False):
            while (i,j) in occupied:j+=1
            v=clean(el);rs=int(str(el.get('rowspan',1)).strip('“”"'));cs=int(str(el.get('colspan',1)).strip('“”"'))
            if not (1<=rs<=50 and 1<=cs<=60):raise ValueError('oversized cell')
            for r in range(i,i+rs):
                for c in range(j,j+cs):
                    if (r,c) in occupied:raise ValueError('overlapping cells')
                    occupied[r,c]=v
            j+=cs
        cells=[v for (r,c),v in occupied.items() if r==i]
        if cells:
            width=max(c for r,c in occupied if r==i)+1
            out.append([occupied.get((i,c),'') for c in range(width)])
    return out
def fetch(title):
    url=URL+urllib.parse.quote(title.replace('’',"'").replace(' ','_'),safe='()')
    request=urllib.request.Request(url,headers={'User-Agent':'ManCaveSportsBook historical research (personal noncommercial project)'})
    with urllib.request.urlopen(request,timeout=30) as r:
        raw=r.read(5000001);final_url=r.geturl()
    if len(raw)>5000000:raise ValueError('source too large')
    soup=BeautifulSoup(raw,'html.parser')
    canonical=soup.find('link',rel='canonical')
    rev=soup.find('meta',property='mw:revisionId')
    actual=soup.find('h1',id='firstHeading')
    name=clean(actual) if actual else title
    if not name:raise ValueError('no source identity')
    tables=[];sections={}
    for el in soup.find_all(['h2','h3','h4','h5','h6','table']):
        if el.name!='table':
            rank=int(el.name[1]);sections={k:v for k,v in sections.items() if k<rank}
            sections[rank]=clean(el).replace('[edit]','').strip();continue
        if 'wikitable' not in el.get('class',[]) or el.find_parent('table'):continue
        context=' / '.join(sections.values())
        if not re.search(r'statistic|career stats',context,re.I):continue
        for sup in el.select('sup,.reference,.sortkey'):sup.decompose()
        try:g=grid(el)
        except (ValueError,TypeError):continue
        first=next((i for i,r in enumerate(g) if r and YEAR.fullmatch(r[0])),None)
        if first is None or first==0 or first>4:continue
        width=len(g[first])
        if width<4 or width>45:continue
        headers=[]
        for col in range(width):
            labels=[]
            for h in g[:first]:
                if col<len(h) and h[col] and (not labels or h[col]!=labels[-1]):labels.append(h[col])
            headers.append(' / '.join(labels) or 'Column '+str(col+1))
        if not re.search(r'year|season',headers[0],re.I):continue
        if not re.search(r'pts|point|yard|yds|gp|games|reb|ast|pass|rush|tackle|sack|reception', ' '.join(headers),re.I):continue
        seasons=[];totals=[]
        for row in g[first:]:
            if len(row)!=width:continue
            if YEAR.fullmatch(row[0]):seasons.append(row)
            elif TOTAL.fullmatch(row[0]):totals.append(row)
        if not seasons:continue
        tables.append(dict(context=context,headers=headers,seasons=seasons,reportedTotals=totals))
    if not tables:raise ValueError('no verified season table shape')
    return dict(id=title.replace(' ','_'),name=name,sourceUrl=canonical.get('href',final_url) if canonical else final_url,revision=rev.get('content') if rev else None,sourceSha256=hashlib.sha256(raw).hexdigest(),tables=tables,groups=[g for g,players in GROUPS.items() if title in players])
titles=list(dict.fromkeys(t for ts in GROUPS.values() for t in ts));profiles=[];missing=[]
existing=ROOT/'archive.json'
prior={p['id']:p for p in json.loads(existing.read_text(encoding='utf-8')).get('profiles',[])} if existing.exists() else {}
def cached(title):
    p=prior.get(title.replace(' ','_'))
    if p and p.get('tables') and p.get('sourceSha256') and str(p.get('sourceUrl','')).startswith('https://en.wikipedia.org/'):
        p=dict(p);p['groups']=[g for g,players in GROUPS.items() if title in players]
        return p
    return None
def task(t):
    try:return t,cached(t) or fetch(t),None
    except Exception as e:return t,None,str(e)[:240]
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
    for title,p,error in ex.map(task,titles):
        if p:profiles.append(p)
        else:missing.append(dict(title=title,reason=error))
        print('OK' if p else 'GAP',title,flush=True)
def source_profile(name):
    return next(p for p in profiles if p['id']==name.replace(' ','_'))
def season_values(p):return [v.replace(',','') for t in p['tables'] for r in t['reportedTotals'] for v in r]
elway=source_profile('John Elway');barry=source_profile('Barry Sanders');erving=source_profile('Julius Erving')
assert '51475' in season_values(elway), 'Elway career passing yards anchor'
assert '15269' in season_values(barry), 'Sanders career rushing yards anchor'
assert any(any(r[0].startswith('1971') for r in t['seasons']) for t in erving['tables']), 'Erving ABA seasons anchor'
assert len(profiles)>=max(120,len(prior)),(len(profiles),missing)
# Merge only identical canonical article URLs; prioritize previously verified identities.
by_url={}
for p in sorted(profiles,key=lambda x:x['id'] not in prior):
    if p['sourceUrl'] in by_url:
        kept=by_url[p['sourceUrl']]
        kept['groups']=list(dict.fromkeys(kept['groups']+p['groups']))
        missing.append(dict(title=p['id'].replace('_',' '),reason='Duplicate canonical identity; see '+kept['name']))
    else:by_url[p['sourceUrl']]=p
profiles=list(by_url.values())
assert len(profiles)>=len(prior)
ROOT.mkdir(parents=True,exist_ok=True)
data=dict(source='Wikipedia contributors',license='CC BY-SA 4.0',licenseUrl=LICENSE,note='Selected article season tables only; original source labels retained. Reported totals are not recalculated, never added across overlapping tables, and not linked to other provider IDs by name. College and professional sections remain separate. Missing articles are listed.',requested=len(titles),profiles=sorted(profiles,key=lambda p:p['name']),missing=missing)
(ROOT/'archive.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
print('VALIDATED',len(profiles),'profiles',sum(len(p['tables']) for p in profiles),'tables',sum(len(t['seasons']) for p in profiles for t in p['tables']),'source season rows')
