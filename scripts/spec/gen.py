import json, re, os
from collections import OrderedDict, Counter
import items_a as A, items_b as B, items_c as C, items_d as D
from effects import BLD_EFFECT, WON_EFFECT

W = json.load(open('/tmp/civ2wiki/civ2data.json'))
EP = json.load(open('/tmp/civ2spec/epoch.json'))
TYPES = open('/tmp/epoch-wt-spec/src/game/types.ts').read()
OUT_DIR = '/tmp/epoch-wt-spec/docs/spec'
os.makedirs(OUT_DIR, exist_ok=True)

def epoch_fields(rest):
    d = {}
    for k in ['attack', 'defense', 'moves', 'cost', 'hp', 'firepower', 'maintenance', 'transport', 'fuel']:
        m = re.search(r'\b' + k + r': (\d+)', rest)
        if m: d[k] = int(m.group(1))
    m = re.search(r"requires: '([^']+)'", rest)
    if m: d['requires'] = m.group(1)
    m = re.search(r"requires: \[([^\]]*)\]", rest)
    if m: d['requires_list'] = re.findall(r"'([^']+)'", m.group(1))
    m = re.search(r"obsoleteBy: '([^']+)'", rest)
    if m: d['obsoleteBy'] = m.group(1)
    m = re.search(r"effect: '((?:[^'\\]|\\.)*)'", rest)
    if m: d['effect'] = m.group(1).replace("\\'", "'")
    return d

EU = {u['id']: dict(name=u['name'], **epoch_fields(u['rest'])) for u in EP['UNIT_TYPES']}
EB = {b['id']: dict(name=b['name'], wonder="wonder: true" in b['rest'], **epoch_fields(b['rest'])) for b in EP['BUILDINGS']}
ET = {t['id']: dict(name=t['name'], **epoch_fields(t['rest'])) for t in EP['TECHS']}
ETNAME = {k: v['name'] for k, v in ET.items()}

def clean(s):
    s = re.sub(r'\[\[[^|\]]*\|([^\]]+)\]\]', r'\1', s)
    s = re.sub(r'\[\[([^\]]+)\]\]', r'\1', s)
    s = re.sub(r'\{\{[Ll]ink2?\|(?:2\|)?([^|}]+)[^}]*\}\}', r'\1', s)
    s = re.sub(r'\{\{(\w+?)2\}\}', r'\1', s)
    s = s.replace('<br>', '; ').replace('<br/>', '; ')
    s = re.sub(r'<[^>]+>', '', s)
    s = re.sub(r'\s*;\s*;', ';', s)
    return s.strip(' ;')

def tnorm(n):
    n = re.sub(r'\s*\((advance|city improvement|building)\)', '', n)
    n = re.sub(r'^The ', '', n)
    n = n.replace('Horsemanship', 'Horseback Riding').replace('Ironworking', 'Iron Working').replace('Guerilla', 'Guerrilla')
    return n.strip()

# ---------------------------------------------------------------- UNITS
UMAP = {'Settlers': 'settler', 'Engineers': 'engineers', 'Warriors': 'warrior', 'Phalanx': 'spearman', 'Archers': 'archer',
        'Legion': 'swordsman', 'Pikemen': 'pikeman', 'Musketeers': 'musketman', 'Fanatics': None, 'Partisans': 'partisan',
        'Alpine Troops': 'alpine', 'Riflemen': 'rifleman', 'Marines': 'marines', 'Paratroopers': 'paratroopers',
        'Mech. Inf': 'mech_inf', 'Horsemen': 'horseman', 'Chariot': 'chariot', 'Elephant': 'elephant', 'Crusaders': 'crusader',
        'Knights': 'knight', 'Dragoons': 'dragoons', 'Cavalry': 'cavalry', 'Armor': 'armor', 'Catapult': 'catapult',
        'Cannon': 'cannon', 'Artillery': 'artillery', 'Howitzer': 'howitzer', 'Fighter': 'fighter', 'Bomber': 'bomber',
        'Helicopter': 'helicopter', 'Stlth Ftr': 'stealth_fighter', 'Stlth Bmbr': 'stealth_bomber', 'Trireme': 'trireme',
        'Caravel': 'caravel', 'Galleon': 'galleon', 'Frigate': 'frigate', 'Ironclad': 'ironclad', 'Destroyer': 'destroyer',
        'Cruiser': 'cruiser', 'AEGIS Cruiser': 'shield_cruiser', 'Battleship': 'battleship', 'Submarine': 'submarine',
        'Carrier': 'carrier', 'Transport': 'transport_ship', 'Cruise Msl': 'cruise_missile', 'Nuclear Msl': None,
        'Diplomat': 'envoy', 'Spy': 'agent', 'Caravan': 'caravan', 'Freight': 'freight', 'Explorer': 'explorer'}
UNIT_NOTES = {
 'Settlers': 'Founds cities, joins cities, terraforms, cleans pollution; costs 1 pop; eats 1-2 food.',
 'Engineers': 'Settler abilities at double speed; can Transform terrain.',
 'Warriors': '', 'Phalanx': '', 'Archers': '', 'Legion': '',
 'Pikemen': 'x2 defence vs mounted units.',
 'Musketeers': '', 'Riflemen': '',
 'Fanatics': 'Buildable only under Fundamentalism; no shield upkeep there.',
 'Partisans': 'Ignores ZOC; all terrain as road; spawn when a qualifying city is captured.',
 'Alpine Troops': 'All terrain as road.',
 'Marines': 'May attack from a ship.',
 'Paratroopers': 'Paradrop up to 10 tiles from a city/airbase.',
 'Horsemen': 'Mounted.', 'Chariot': 'Mounted.', 'Elephant': 'Mounted.', 'Crusaders': 'Mounted.', 'Knights': 'Mounted.',
 'Dragoons': 'Mounted.', 'Cavalry': 'Mounted.',
 'Howitzer': 'Ignores City Walls.',
 'Fighter': 'Range 1 turn; can attack air units; sees 2.',
 'Bomber': 'Range 2 turns; cannot be attacked except by fighters; sees 2.',
 'Helicopter': 'Can stay aloft but loses HP each turn outside a city; anyone can attack it; sees 2; detects subs.',
 'Stlth Ftr': 'Range 1; attacks air.', 'Stlth Bmbr': 'Range 2.',
 'Trireme': 'Carries 2; must end turn next to land or may be lost (human only).',
 'Caravel': 'Carries 3.', 'Galleon': 'Carries 4.', 'Frigate': 'Carries 2.',
 'Destroyer': 'Sees 2; detects submarines.', 'Cruiser': 'Sees 2; detects subs.',
 'AEGIS Cruiser': 'x5 defence vs air and missiles; sees 2.',
 'Battleship': 'Sees 2.', 'Submarine': 'Invisible to most; carries 8 missiles; attacks ships only.',
 'Carrier': 'Carries 8 air units.', 'Transport': 'Carries 8.',
 'Cruise Msl': 'One-shot; range 1 turn.',
 'Nuclear Msl': 'One-shot nuke; requires Manhattan Project somewhere; range 1 turn.',
 'Diplomat': 'Espionage missions (consumed); ignores ZOC.',
 'Spy': 'Advanced missions, may survive; ignores ZOC; sees 2.',
 'Caravan': 'Trade route / help wonder; ignores ZOC.',
 'Freight': 'As Caravan, 50% more trade revenue.',
 'Explorer': 'All terrain as road; ignores ZOC.',
}
# Corrections to wiki data (flagged uncertain).
UNIT_FIX = {'Settlers': {'cost': (30, 'wiki data says 40; rules.txt memory says 30')},
            'Diplomat': {'def': (1, 'wiki data says 0; original rules believed D1')}}
UNIT_P0 = {'Settlers', 'Warriors', 'Phalanx', 'Archers', 'Horsemen', 'Legion', 'Trireme', 'Diplomat', 'Caravan', 'Musketeers', 'Engineers', 'Catapult'}
UNIT_P2 = {'Fanatics', 'Explorer'}
units_tbl = []
for name, u in W['Units'].items():
    row = OrderedDict(name=name, cost=u['cost'], att=u['att'], def_=u['def'], hp=u['hps'] * 10, fp=u['fpwr'], moves=u['mvs'],
                      domain=u['domain'], range=u.get('rng', 0), hold=u.get('hold', 0), requires=tnorm(u['preq']) if u['preq'] != 'n/a' else '-',
                      obsolete=tnorm(u['obs']) if u['obs'] not in ('n/a', 'None') else '-', upgrade=u['upgr'] if u['upgr'] != 'n/a' else '-',
                      notes=UNIT_NOTES.get(name, ''), uncertain='')
    for k, (v, why) in UNIT_FIX.get(name, {}).items():
        row['def_' if k == 'def' else k] = v; row['uncertain'] = why
    eid = UMAP.get(name)
    e = EU.get(eid) if eid else None
    row['epoch'] = e['name'] if e else None
    if e:
        es = f"{e.get('attack')}/{e.get('defense')}/{e.get('moves')} c{e.get('cost')} hp{e.get('hp',10)} fp{e.get('firepower',1)} req {ETNAME.get(e.get('requires'), e.get('requires','-'))}"
        diffs = []
        if e.get('attack') != row['att'] or e.get('defense') != row['def_'] or e.get('moves') != row['moves']: diffs.append('A/D/M')
        if e.get('cost') != row['cost']: diffs.append('cost')
        if e.get('hp', 10) != row['hp'] or e.get('firepower', 1) != row['fp']: diffs.append('HP/FP')
        if tnorm(ETNAME.get(e.get('requires'), '-')) != row['requires'] and not (row['requires'] == '-' and not e.get('requires')): diffs.append('prereq')
        row['epoch_stats'] = es; row['epoch_diff'] = ','.join(diffs) or 'same'
    else:
        row['epoch_stats'] = ''; row['epoch_diff'] = 'MISSING'
    units_tbl.append(row)
units_tbl.append(OrderedDict(name='Barbarian Leader', cost=0, att=0, def_=0, hp=10, fp=1, moves=1, domain='Ground', range=0, hold=0, requires='-',
                             obsolete='-', upgrade='-', notes='Barbarian-only; captured alone for ransom.', uncertain='stats approximate',
                             epoch='barbarian leader flag', epoch_stats='Explorer stats', epoch_diff='n/a'))

# ---------------------------------------------------------------- BUILDINGS
BMAP = {'Airport': 'airport', 'Aqueduct': 'aqueduct', 'Bank': 'bank', 'Barracks': 'barracks', 'Capitalization': 'coinage',
        'Cathedral': 'cathedral', 'City Walls': 'walls', 'Coastal Fortress': 'coastal_defense', 'Colosseum': 'colosseum',
        'Courthouse': 'courthouse', 'Factory': 'factory', 'Granary': 'granary', 'Harbor': 'harbor', 'Hydro Plant': None,
        'Library': 'library', 'Manufacturing Plant': 'mfg_plant', 'Marketplace': 'marketplace', 'Mass Transit': 'mass_transit',
        'Nuclear Plant': None, 'Offshore Platform': 'offshore_platform', 'Palace': 'palace', 'Police Station': 'police',
        'Port Facility': 'port', 'Power Plant': 'power_plant', 'Recycling Center': 'recycling', 'Research Lab': 'research_lab',
        'SAM Missile Battery': 'sam_battery', 'SDI Defense': None, 'SS Component': 'ss_component', 'SS Module': 'ss_module',
        'SS Structural': 'ss_structure', 'Sewer System': 'sewer', 'Solar Plant': None, 'Stock Exchange': 'stock_exchange',
        'Superhighways': None, 'Supermarket': None, 'Temple': 'temple', 'University': 'university'}
BLD_FIX = {'Sewer System': 'Growth cap: needed beyond size 16 in original rules (wiki page says 12).',
           'Palace': 'Free in first city; only one; building it elsewhere moves the capital.',
           'Capitalization': 'Not a building: shields become gold each turn.',
           'SS Structural': 'Needs Apollo Program built by any civ. Max 39.',
           'SS Component': 'Thrust or fuel; needs Apollo. Max 16.', 'SS Module': 'Habitation / life support / solar; needs Apollo. Max 12.',
           'Harbor': 'Coastal only.', 'Offshore Platform': 'Coastal only.', 'Coastal Fortress': 'Coastal only.', 'Port Facility': 'Coastal only.',
           'Temple': '1 content (+1 with Mysticism); doubled by Oracle.', 'Police Station': 'Also -1 unhappy per unit abroad (Republic/Democracy).',
           'Supermarket': 'Farmland +50% food; city tile counts as farmland.', 'Superhighways': '+50% trade on road/rail tiles (not farmland); raises trade route revenue.'}
BLD_P0 = {'Palace', 'Temple', 'Granary', 'Barracks', 'Library', 'Marketplace', 'City Walls', 'Aqueduct', 'Courthouse', 'Harbor', 'Colosseum', 'Cathedral', 'Factory', 'University', 'Sewer System'}
blds_tbl = []
for name, b in W['Buildings'].items():
    eid = BMAP.get(name); e = EB.get(eid) if eid else None
    row = OrderedDict(name=name, cost=b.get('cost'), upkeep=b.get('maint'), requires=tnorm(b.get('reqtech', '-')), needs_building=tnorm(b.get('reqbuild', '')) or '-',
                      effect=BLD_EFFECT[name], notes=BLD_FIX.get(name, ''), epoch=e['name'] if e else None)
    if e:
        row['epoch_stats'] = f"c{e.get('cost')} up{e.get('maintenance')} req {ETNAME.get(e.get('requires'), '-')}; {e.get('effect','')}"
        diffs = []
        if str(e.get('cost')) != str(row['cost']): diffs.append('cost')
        if str(e.get('maintenance')) != str(row['upkeep']): diffs.append('upkeep')
        if tnorm(ETNAME.get(e.get('requires'), '-')) != row['requires'] and row['requires'] != '-': diffs.append('prereq')
        row['epoch_diff'] = ','.join(diffs) or 'same'
    else:
        row['epoch_stats'] = ''; row['epoch_diff'] = 'MISSING'
    blds_tbl.append(row)

# ---------------------------------------------------------------- WONDERS
WMAP = {'Pyramids': 'pyramids', 'Hanging Gardens': 'hanging_gardens', 'Colossus': 'colossus', 'Lighthouse': 'lighthouse',
        'Great Library': 'great_library', 'Oracle': 'oracle', 'Great Wall': 'great_wall', "Sun Tzu's War Academy": 'sun_tzu',
        "King Richard's Crusade": 'ironworks', "Marco Polo's Embassy": 'marco_polo', "Michelangelo's Chapel": 'michelangelo',
        "Copernicus' Observatory": 'copernicus', "Magellan's Expedition": None, "Shakespeare's Theatre": 'shakespeare',
        "Leonardo's Workshop": 'leonardo', "J. S. Bach's Cathedral": 'sun_temple', "Isaac Newton's College": 'newton',
        "Adam Smith's Trading Company": 'adam_smith', "Darwin's Voyage": 'darwin', 'Statue of Liberty': 'liberty',
        'Eiffel Tower': None, "Women's Suffrage": 'suffrage', 'Hoover Dam': 'hoover', 'Manhattan Project': None,
        'United Nations': None, 'Apollo Program': 'apollo', 'SETI Program': 'seti', 'Cure for Cancer': 'cure'}
W_PARTIAL = {"King Richard's Crusade": 'loose analogue only (Epoch Ironworks: Industrialization, +50% shields)',
             "J. S. Bach's Cathedral": 'loose analogue only (Epoch Sun Temple: Theology, temples calm 2)',
             'Statue of Liberty': 'Epoch effect differs (no war weariness; 1-turn revolutions)',
             'Pyramids': 'Epoch uses +25% shields (original Civ II manual text); wiki data says Granary in every city',
             'Oracle': 'Epoch: +2 happy in all cities, no obsolescence; Civ II: doubles Temples, obsolete with Theology',
             'Hanging Gardens': 'Epoch: +1 content all cities; Civ II: +1 all, +3 in host city (wiki)'}
W_ERA = {}
for era, names in [('Ancient', ['Pyramids', 'Hanging Gardens', 'Colossus', 'Lighthouse', 'Great Library', 'Oracle', 'Great Wall']),
                   ('Renaissance', ["Sun Tzu's War Academy", "King Richard's Crusade", "Marco Polo's Embassy", "Michelangelo's Chapel", "Copernicus' Observatory", "Magellan's Expedition", "Shakespeare's Theatre"]),
                   ('Industrial', ["Leonardo's Workshop", "J. S. Bach's Cathedral", "Isaac Newton's College", "Adam Smith's Trading Company", "Darwin's Voyage", 'Statue of Liberty', 'Eiffel Tower']),
                   ('Modern', ["Women's Suffrage", 'Hoover Dam', 'Manhattan Project', 'United Nations', 'Apollo Program', 'SETI Program', 'Cure for Cancer'])]:
    for n in names: W_ERA[n] = era
W_SCOPE = {'Hanging Gardens': 'civ', 'Pyramids': 'civ (granary reading) / city (+25% reading)', 'Colossus': 'city', 'Lighthouse': 'civ', 'Great Library': 'civ', 'Oracle': 'civ', 'Great Wall': 'civ',
           "Sun Tzu's War Academy": 'civ', "King Richard's Crusade": 'city', "Marco Polo's Embassy": 'civ', "Michelangelo's Chapel": 'civ',
           "Copernicus' Observatory": 'city', "Magellan's Expedition": 'civ', "Shakespeare's Theatre": 'city', "Leonardo's Workshop": 'civ',
           "J. S. Bach's Cathedral": 'continent (manual) / civ (observed)', "Isaac Newton's College": 'city', "Adam Smith's Trading Company": 'civ',
           "Darwin's Voyage": 'once', 'Statue of Liberty': 'civ', 'Eiffel Tower': 'civ', "Women's Suffrage": 'civ', 'Hoover Dam': 'civ (manual: continent)',
           'Manhattan Project': 'world', 'United Nations': 'civ', 'Apollo Program': 'world', 'SETI Program': 'civ', 'Cure for Cancer': 'civ'}
wond_tbl = []
order = [n for era in ['Ancient', 'Renaissance', 'Industrial', 'Modern'] for n in W_ERA if W_ERA[n] == era]
for name in order:
    w = W['Wonders'][name]
    eid = WMAP.get(name); e = EB.get(eid) if eid else None
    row = OrderedDict(name=name, era=W_ERA[name], cost=w.get('cost'), requires=tnorm(w.get('reqtech', '-')), obsolete=tnorm(w.get('obsolete', '-')),
                      scope=W_SCOPE.get(name, ''), effect=WON_EFFECT[name], epoch=e['name'] if e else None, note=W_PARTIAL.get(name, ''))
    if e:
        row['epoch_stats'] = f"c{e.get('cost')} req {ETNAME.get(e.get('requires'), '-')} obs {ETNAME.get(e.get('obsoleteBy'), '-')}; {e.get('effect','')}"
    else:
        row['epoch_stats'] = ''
    wond_tbl.append(row)
wond_tbl_fix = {'Eiffel Tower': 'Civ II v1 manual: +25% to AI attitude improvement / reputation reset; wiki: forgives past mistakes (reputation).'}

# ---------------------------------------------------------------- TECHS
ET_BY_NORM = {tnorm(v['name']): k for k, v in ET.items()}
tech_tbl = []
for name, t in sorted(W['Techs'].items(), key=lambda kv: tnorm(kv[0])):
    n = tnorm(name)
    enables = [tnorm(x) for x in (t.get('units') or []) + (t.get('city') or [])]
    if t.get('notes'): enables.append(clean(t['notes']))
    gov = {'Monarchy': 'Monarchy gov', 'Republic': 'Republic gov', 'Democracy': 'Democracy gov', 'Communism': 'Communism gov', 'Fundamentalism': 'Fundamentalism gov'}.get(n)
    if gov: enables.insert(0, gov)
    eid = ET_BY_NORM.get(n)
    e = ET.get(eid) if eid else None
    req = [tnorm(r) for r in (t.get('reqtechs') or [])]
    row = OrderedDict(name=n, epoch_era=t.get('epoch'), category=t.get('category'), requires=' + '.join(req) or '-', enables='; '.join(enables),
                      obsoletes=tnorm(t.get('obsoletes', '')) or '-', ai_value=t.get('aiValue'), civ_mod=t.get('civilizedModifier'),
                      epoch=e['name'] if e else None)
    if e:
        ereq = sorted(tnorm(ETNAME.get(r, r)) for r in e.get('requires_list', []))
        row['epoch_requires'] = ' + '.join(ereq) or '-'
        row['epoch_diff'] = 'same' if sorted(req) == ereq else 'prereq differs'
    else:
        row['epoch_requires'] = ''; row['epoch_diff'] = 'MISSING' if n not in ('Plumbing',) else 'n/a (unused)'
    tech_tbl.append(row)
civ2_tech_norms = {r['name'] for r in tech_tbl}
epoch_only_techs = [v['name'] for k, v in ET.items() if tnorm(v['name']) not in civ2_tech_norms]

# ---------------------------------------------------------------- GOVERNMENTS
gov_tbl = [
 OrderedDict(name='Anarchy', epoch='Anarchy', max_rate='60%', corruption='Very high (distance)', free_units='3/city (or size)', settler_food=1, martial_law='3 x1', unhappy_abroad='-', trade_bonus='-', tile_penalty='yes', celebration='none', special='No taxes or science; no upkeep; lasts to next Oedo year'),
 OrderedDict(name='Despotism', epoch='Autocracy', max_rate='60%', corruption='High (distance)', free_units='3/city (or size)', settler_food=1, martial_law='3 x1', unhappy_abroad='-', trade_bonus='-', tile_penalty='yes', celebration='penalty lifted', special='Starting government'),
 OrderedDict(name='Monarchy', epoch='Monarchy', max_rate='70%', corruption='Moderate (distance)', free_units='3/city', settler_food=1, martial_law='3 x1', unhappy_abroad='-', trade_bonus='-', tile_penalty='no', celebration='+1 trade on trade tiles', special=''),
 OrderedDict(name='Communism', epoch='Collective', max_rate='80%', corruption='Low, flat (no distance)', free_units='3/city', settler_food=2, martial_law='3 x2', unhappy_abroad='-', trade_bonus='-', tile_penalty='no', celebration='+1 trade on trade tiles', special='Veteran spies; no empire-size unhappiness; Cathedrals -1'),
 OrderedDict(name='Fundamentalism', epoch='Creed', max_rate='80%', corruption='Very low', free_units='10/city', settler_food=2, martial_law='n/a', unhappy_abroad='-', trade_bonus='-', tile_penalty='no', celebration='+1 trade on trade tiles', special='No unhappiness; tithes; science -50%; Fanatics'),
 OrderedDict(name='Republic', epoch='Senate', max_rate='80%', corruption='Low (distance)', free_units='0', settler_food=2, martial_law='-', unhappy_abroad='1 per unit beyond first', trade_bonus='+1 on trade tiles', tile_penalty='no', celebration='rapture growth', special='Senate ~50%'),
 OrderedDict(name='Democracy', epoch='Commonwealth', max_rate='100%', corruption='None/minimal', free_units='0', settler_food=2, martial_law='-', unhappy_abroad='2 per unit', trade_bonus='+1 on trade tiles', tile_penalty='no', celebration='rapture growth', special='Immune to bribery/incite; senate always; collapse after 2 disorder turns; Courthouse +1 happy'),
]

# ---------------------------------------------------------------- TERRAIN / SPECIALS
m = re.search(r'export const TERRAIN_YIELD[^=]*=\s*\{(.*?)\n\};', TYPES, re.S)
ETY = {k: dict(f=int(f), s=int(s), t=int(t), mv=int(mv), d=float(d)) for k, f, s, t, mv, d in re.findall(r"(\w+): \{ food: (\d+), shields: (\d+), trade: (\d+), moveCost: (\d+), defense: ([\d.]+) \}", m.group(1))}
terr_tbl = [
 # name, f,s,t, move, def, irrigate, mine, transform, specials
 ('Desert', 0, 1, 0, 1, 'x1', '+1 food (5)', '+1 shield (5)', 'Plains', 'Oasis 3/1/0; Oil 0/4/0', '+1 trade with road'),
 ('Forest', 1, 2, 0, 2, 'x1.5', '-> Plains (5)', '-> Swamp (15)', 'Grassland', 'Pheasant 3/2/0; Silk 1/2/3', ''),
 ('Glacier', 0, 0, 0, 2, 'x1', 'no', '+1 shield (15)', 'Tundra', 'Ivory 1/1/4; Oil 0/4/0', ''),
 ('Grassland', 2, 0, 0, 1, 'x1', '+1 food (5)', '-> Forest (15)', 'Hills', 'Shield 2/1/0 (special grassland)', '+1 trade with road'),
 ('Hills', 1, 0, 0, 2, 'x2', '+1 food (10)', '+3 shields (10)', 'Plains', 'Coal 1/2/0; Wine 1/0/4', 'city site +defence'),
 ('Jungle', 1, 0, 0, 2, 'x1.5', '-> Grassland (15)', '-> Forest (15)', 'Plains', 'Gems 1/0/4; Fruit 4/0/1', ''),
 ('Mountains', 0, 1, 0, 3, 'x3', 'no', '+2 shields (10) [wiki: +1]', 'Hills', 'Gold 0/1/6; Iron 0/4/0', ''),
 ('Ocean', 1, 0, 2, 1, 'x1', 'no', 'no', 'no', 'Fish 3/0/2; Whales 2/2/3', 'sea units only'),
 ('Plains', 1, 1, 0, 1, 'x1', '+1 food (5)', '-> Forest (15)', 'Grassland', 'Buffalo 1/3/0; Wheat 3/1/0', '+1 trade with road'),
 ('Swamp', 1, 0, 0, 2, 'x1.5', '-> Grassland (15)', '-> Forest (15)', 'Plains', 'Peat 1/4/0; Spice 3/0/4', ''),
 ('Tundra', 1, 0, 0, 1, 'x1', '+1 food (10)', 'no', 'Desert', 'Game 3/1/0; Furs 2/0/3', ''),
 ('River (feature)', '+0', '+0', '+1', '1/3 along', '+50%', 'water source', '-', '-', '-', 'Bridge Building for roads'),
]
EPOCH_SPECIALS = {sid: (n, ts, int(f), int(s), int(t)) for sid, n, ts, f, s, t in re.findall(r"\{ id: '(\w+)', name: '([^']+)', terrains: \[([^\]]*)\], food: (\d+), shields: (\d+), trade: (\d+) \}", TYPES)}
spec_civ2 = [('Oasis', 'Desert', 3, 1, 0), ('Oil', 'Desert/Glacier', 0, 4, 0), ('Pheasant', 'Forest', 3, 2, 0), ('Silk', 'Forest', 1, 2, 3),
             ('Ivory', 'Glacier', 1, 1, 4), ('Shield (grassland)', 'Grassland', 2, 1, 0), ('Coal', 'Hills', 1, 2, 0), ('Wine', 'Hills', 1, 0, 4),
             ('Gems', 'Jungle', 1, 0, 4), ('Fruit', 'Jungle', 4, 0, 1), ('Gold', 'Mountains', 0, 1, 6), ('Iron', 'Mountains', 0, 4, 0),
             ('Fish', 'Ocean', 3, 0, 2), ('Whales', 'Ocean', 2, 2, 3), ('Buffalo', 'Plains', 1, 3, 0), ('Wheat', 'Plains', 3, 1, 0),
             ('Peat', 'Swamp', 1, 4, 0), ('Spice', 'Swamp', 3, 0, 4), ('Game', 'Tundra', 3, 1, 0), ('Furs', 'Tundra', 2, 0, 3)]
SPEC_MAP = {'Oasis': 'oasis', 'Oil': 'oil', 'Pheasant': 'pheasant', 'Silk': 'silk', 'Ivory': 'ivory', 'Shield (grassland)': None, 'Coal': 'coal', 'Wine': 'wine',
            'Gems': 'gems', 'Fruit': 'fruit', 'Gold': 'gold', 'Iron': 'iron', 'Fish': 'fish', 'Whales': 'whales', 'Buffalo': 'bison', 'Wheat': 'wheat',
            'Peat': 'peat', 'Spice': 'spice', 'Game': 'game', 'Furs': 'furs'}
TERR_ID = {'Desert': 'desert', 'Forest': 'forest', 'Glacier': 'glacier', 'Grassland': 'grassland', 'Hills': 'hills', 'Jungle': 'jungle', 'Mountains': 'mountains', 'Ocean': 'ocean', 'Plains': 'plains', 'Swamp': 'swamp', 'Tundra': 'tundra', 'Tundra': 'tundra'}

civ_tbl = [('White', 'Romans', 'Caesar / Livia'), ('White', 'Russians', 'Lenin / Catherine the Great'), ('White', 'Celts', 'Cunobelin / Boadicea'),
           ('Green', 'Babylonians', 'Hammurabi / Ishtari'), ('Green', 'Zulus', 'Shaka / Shakala'), ('Green', 'Japanese', 'Tokugawa / Amaterasu'),
           ('Blue', 'Germans', 'Frederick / Maria Theresa'), ('Blue', 'French', 'Louis XIV / Joan of Arc'), ('Blue', 'Vikings', 'Canute / Gunnhild'),
           ('Yellow', 'Egyptians', 'Ramesses / Cleopatra'), ('Yellow', 'Aztecs', 'Montezuma / Nazca'), ('Yellow', 'Spanish', 'Philip II / Isabella'),
           ('Cyan', 'Americans', 'Abe Lincoln / E. Roosevelt'), ('Cyan', 'Chinese', 'Mao Tse Tung / Wu Zhao'), ('Cyan', 'Persians', 'Xerxes / Scheherezade'),
           ('Orange', 'Greeks', 'Alexander / Hippolyta'), ('Orange', 'English', 'Henry VIII / Elizabeth I'), ('Orange', 'Carthaginians', 'Hannibal / Dido'),
           ('Purple', 'Indians', 'Mohandas Gandhi / Indira Gandhi'), ('Purple', 'Mongols', 'Genghis Khan / Bortei'), ('Purple', 'Sioux', 'Sitting Bull / Sacajawea')]
EPOCH_CIVS = dict(re.findall(r"\{ id: \d+, name: '([^']+)', adjective: '[^']+', leader: '([^']+)'", TYPES))

diff_tbl = [('Chieftain', 6, '0%', 'x0.25', 50, 570), ('Warlord', 5, '0%', 'x0.5', 0, '570-520'), ('Prince', 4, '0%', 'x0.75', 0, '570-470'),
            ('King', 3, '0%', 'x1', 0, '520-420'), ('Emperor', 2, '20%', 'x1.25', 0, '470-420'), ('Deity', 1, '40%', 'x1.5', 0, 420)]
EPOCH_DIFF = {'Chieftain', 'Warlord', 'Prince', 'King'}

# ---------------------------------------------------------------- ITEMS
SYSTEMS = [
 ('MAP', 'Map, world generation & calendar', A.MAP), ('GEN', 'New game, options, difficulty & civs', A.GEN),
 ('TER', 'Terrain, rivers & specials', A.TER), ('TIMP', 'Terrain improvements & settler work', A.TIMP),
 ('CITY', 'Cities: founding, growth, production, capture', A.CITY), ('HAP', 'Happiness, disorder & We Love the King Day', A.HAP),
 ('ECON', 'Trade, taxes, corruption & upkeep', A.ECON), ('SCI', 'Science & research rules', A.SCI),
 ('TECH', 'Advances (tech tree entries)', None), ('BLD', 'City improvements', None), ('WON', 'Wonders of the World', None),
 ('UNIT', 'Unit rules', B.UNIT), ('UT', 'Unit types', None), ('MOVE', 'Movement, ZOC, transport, air & goto', B.MOVE),
 ('CBT', 'Combat', B.CBT), ('NUKE', 'Nuclear weapons, SDI & meltdown', B.NUKE), ('ORD', 'Unit orders & hotkeys', B.ORD),
 ('GOV', 'Governments, revolution & senate', A.GOV), ('DIP', 'Diplomacy & reputation', C.DIP), ('AI', 'AI behaviour, personalities & attitudes', C.AI),
 ('ESP', 'Espionage (Diplomat & Spy)', C.ESP), ('TRD', 'Trade routes, caravans & commodities', C.TRD), ('BAR', 'Barbarians & villages', C.BAR),
 ('POL', 'Pollution & global warming', C.POL), ('SPC', 'Spaceship', C.SPC), ('VIC', 'Victory, score & Hall of Fame', C.VIC),
 ('UI', 'Menus & hotkeys', D.UI), ('ADV', 'Advisors & world reports', D.ADV), ('CSC', 'City screen', D.CSC), ('MV', 'Map view & status window', D.MV),
 ('PED', 'Civilopedia', D.PED), ('PRES', 'Presentation: intro, throne room, council, movies, sound', D.PRES), ('SAVE', 'Save / load / autosave', D.SAVE),
 ('CHT', 'Cheat menu & editors', D.CHT),
]

items = []
REWRITE = {
 'Go Home (h)': "'h' outside a city paths the unit to its home city.",
 'Unload (u)': "'u' on a loaded ship activates its cargo.",
 'Paradrop (p for paratroopers)': "'p' with Paratroopers in a city/airbase asks for a drop target within 10 tiles.",
 'Airlift (l)': "'l' in an Airport city lists other Airport cities as destinations.",
 'Explore (x)': "'x' puts the unit on auto-explore.",
 'Plant Nuclear Device': 'Spy mission list includes Plant Nuclear Device only when its prerequisites are met.',
 'Space victory': 'Arrival of the first spaceship ends the game with a space victory screen.',
 'Nuclear rhetoric': 'A nuclear-armed AI mentions its weapons when meeting.',
}
TECH_UNC = {'Superconductor': 'wiki data says Laser + Plastics; the Civ II-derived Freeciv tree uses Nuclear Power + Laser', 'Trade': 'verify prerequisites against rules.txt'}
def add(prefix, title, pri, rule, acc, epoch=None, unc=False, civ2_name=None, extra=None):
    n = sum(1 for i in items if i['system'] == prefix) + 1
    it = OrderedDict(id=f'{prefix}-{n:02d}' if n < 100 else f'{prefix}-{n}', system=prefix, title=title, civ2_name=civ2_name or title,
                     epoch_name=epoch, priority=pri, rule=rule, acceptance=acc, uncertain=bool(unc))
    if extra: it.update(extra)
    items.append(it)

WON_GENERIC = [
 ("Wonders are unique", "P0", "Each of the 28 wonders can exist once in the world; built with shields like improvements (cannot be sold, no upkeep).", "Second civ cannot start a wonder already completed; wonder has no upkeep.", None, False),
 ("Wonder race", "P0", "When another civ completes a wonder you are building, you are told and must switch; shields keep their category (wonder->wonder free).", "Losing a race prompts a production change without penalty to another wonder.", "freeBuildingSwitch", False),
 ("Wonder completion notice", "P0", "Completion is announced to all civs; Wonders report updated.", "Global notice on completion.", None, False),
 ("Wonder obsolescence", "P0", "Wonders with an obsoleting advance stop working (effect ends; still count for score). Civ II ties expiry to the owner learning the advance (verify; some sources say any civ).", "Great Wall walls vanish after its obsoleting tech is learned.", "obsoleteBy (owner)", True),
 ("Wonder lost on city destruction", "P1", "If the host city is destroyed the wonder is lost forever ('lost' in report); captured city transfers it.", "Destroyed city's wonder shows as lost and can't be rebuilt.", None, False),
 ("Caravans help wonders", "P0", "Caravan/Freight add their full shield cost to a wonder in progress in the city they enter.", "A Caravan entering a city building a wonder can add its 50 shields to it.", None, False),
 ("Buying wonders", "P1", "Wonders can be bought at double the improvement rate.", "Buy price for a wonder is ~2x a building with same remaining shields.", None, True),
 ("Wonder scope", "P1", "Effects are city-only, continent-only, civ-wide or world-wide as listed in the table.", "Colossus affects only its city; Michelangelo all cities.", None, False),
 ("Wonder score", "P0", "+20 score per wonder.", "Score increases by 20.", None, False),
]
BLD_GENERIC = [
 ("Improvement upkeep", "P0", "Gold upkeep per turn as tabled; unpaid upkeep sells buildings.", "Treasury decreases by total upkeep each turn.", "maintenance", False),
 ("Building prerequisites", "P0", "Some improvements need another first (Bank<-Marketplace, University<-Library, Sewer<-Aqueduct, Stock Exchange<-Bank, Research Lab<-University, plants/Mfg Plant<-Factory).", "Change list hides improvements lacking their prerequisite building.", None, False),
 ("Coastal-only improvements", "P1", "Harbour, Offshore Platform, Coastal Fortress, Port Facility need a coastal city.", "Inland cities cannot build them.", "requiresCoast", False),
 ("One power plant counts", "P1", "Power, Hydro, Nuclear and Solar plants do not stack; only one boosts the Factory (+25% each of Factory/Mfg Plant effect per rules).", "Two plants give no extra bonus.", None, True),
 ("Improvements destroyed on capture", "P1", "Each improvement has a chance to be destroyed when a city is captured; Palace always removed.", "Captured city loses some buildings.", None, True),
]

for prefix, title, lst in SYSTEMS:
    if lst is not None:
        for t in lst:
            ttl, pri, rule, acc, ep, unc = t
            if acc.strip() in ('N/A', 'Optional.', 'Works.', 'Visible.') and rule.startswith('See '): continue
            if acc.strip() == 'N/A': continue
            if ttl in REWRITE: acc = REWRITE[ttl]
            elif acc.startswith('See ') or acc in ('Optional.', 'Out of scope.'): continue
            add(prefix, ttl, pri, rule, acc, ep, unc)
    elif prefix == 'TECH':
        add('TECH', 'Tech tree completeness', 'P0', f'All {len(tech_tbl)-1} researchable Civ II advances (plus unused Plumbing) exist with the prerequisites in the Advances table.', 'Every advance in the table is present with identical prerequisites.', None, False)
        for r in tech_tbl:
            if r['name'] == 'Plumbing': continue
            pri = 'P1'
            tu = TECH_UNC.get(r['name'])
            add('TECH', r['name'], pri, (f"(?) {tu}. " if tu else '') + f"Requires {r['requires']}. Era {r['epoch_era']}, {r['category']}. Enables: {r['enables'] or '-'}. Obsoletes: {r['obsoletes']}.",
                f"'{r['name']}' researchable only after {r['requires']}; unlocks listed items.", r['epoch'], bool(tu), extra={'table': 'advances'})
    elif prefix == 'BLD':
        for t in BLD_GENERIC: add('BLD', *t)
        for r in blds_tbl:
            pri = 'P0' if r['name'] in BLD_P0 else ('P1' if r['name'] not in ('Solar Plant',) else 'P1')
            unc = r['name'] in ('Sewer System',)
            add('BLD', r['name'], pri, f"Cost {r['cost']}, upkeep {r['upkeep']}, requires {r['requires'] if r['requires'] != '-' else 'nothing'}" + (f" and {r['needs_building']}" if r['needs_building'] != '-' else '') + f". {r['effect']} {r['notes']}".strip(),
                f"{r['name']} buildable {('from the start' if r['requires'] == '-' else 'with ' + r['requires'])}, costs {r['cost']} shields and {r['upkeep']} gold/turn; in play: {r['effect']}", r['epoch'], unc, extra={'table': 'improvements'})
    elif prefix == 'WON':
        for t in WON_GENERIC: add('WON', *t)
        for r in wond_tbl:
            unc = r['name'] in ('Pyramids', 'Eiffel Tower', 'Hanging Gardens', "J. S. Bach's Cathedral")
            eff = r['effect'] + (' ' + wond_tbl_fix[r['name']] if r['name'] in wond_tbl_fix else '')
            add('WON', r['name'], 'P1', f"{r['era']}; cost {r['cost']}; requires {r['requires']}; obsolete {r['obsolete']}; scope {r['scope']}. {eff}",
                f"{r['name']} costs {r['cost']}, needs {r['requires']}, " + (f"stops working after {r['obsolete']}; " if r['obsolete'] != '-' else '') + "and in play: " + r['effect'].replace('(?) ', ''),
                (r['epoch'] + (' (' + r['note'] + ')' if r['note'] else '')) if r['epoch'] else None, unc, extra={'table': 'wonders'})
    elif prefix == 'UT':
        for r in units_tbl:
            nm = r['name']
            pri = 'P0' if nm in UNIT_P0 else ('P2' if nm in UNIT_P2 or nm == 'Barbarian Leader' else 'P1')
            add('UT', nm, pri, f"{r['domain']} A{r['att']} D{r['def_']} M{r['moves']} HP{r['hp']} FP{r['fp']}; cost {r['cost']}; requires {r['requires']}; obsolete by {r['obsolete']} (upgrades to {r['upgrade']}). {r['notes']}".strip(),
                f"{nm} exists with A/D/M {r['att']}/{r['def_']}/{r['moves']}, HP {r['hp']}, FP {r['fp']}, cost {r['cost']}, prerequisite {r['requires']}.", r['epoch'], bool(r['uncertain']), extra={'table': 'units'})

# government items get table cross-link; add civ/difficulty entity items to GEN

# ---------------------------------------------------------------- DEFINING EXPERIENCE
DEFINING = [
 ('Isometric map with civ-coloured unit shields, order letters and health bars', 'MV-01, UNIT-11'),
 ('Hit points and firepower combat (Phalanx no longer beats a Battleship)', 'CBT-01, CBT-02'),
 ('Full 51-unit roster incl. Fanatics, Nuclear Msl, AEGIS, Stealth, Partisans', 'UT-*'),
 ('All 28 wonders with their exact Civ II effects (Magellan, Eiffel, Bach, KRC, Manhattan, UN included)', 'WON-*'),
 ('89-advance tech tree with Civ II prerequisites and Future Tech', 'TECH-*'),
 ('Seven governments with rate caps, martial law, war weariness, senate, Democracy collapse', 'GOV-*'),
 ("We Love the King Day celebrations and rapture growth", 'HAP-14, HAP-15'),
 ('21-tile fat-cross city screen with clickable tiles, specialists, Happy panel, Buy/Change', 'CSC-*'),
 ('Six difficulty levels up to Deity, with content base 6..1', 'GEN-02, GEN-03'),
 ('Caravans: trade routes with commodities and help-build-wonder', 'TRD-*'),
 ('Diplomats/Spies: embassy, steal tech, sabotage, incite revolt, bribe, poison, suitcase nuke', 'ESP-*'),
 ('Diplomacy meetings with leader portraits, tribute demands, cease-fire/peace/alliance and reputation', 'DIP-*'),
 ('Advisors F1-F6 and world reports F7-F12 (Wonders, Top 5 Cities, Score, Demographics, Spaceships)', 'UI, ADV'),
 ('High Council live-action advisers and Wonder movies', 'PRES-05, PRES-06'),
 ('Throne Room rewards', 'PRES-03'),
 ('Pollution, global warming, nuclear fallout and SDI', 'POL-*, NUKE-*'),
 ('Spaceship race with structurals/components/modules and Apollo Program', 'SPC-*'),
 ('Settlers/Engineers terraforming: irrigation, mines, roads, railroads, farmland, transform, fortress, airbase', 'TIMP-*'),
 ('Civilopedia with stats and flavour text for everything', 'PED-*'),
 ('Score, Civilization Rating, retirement at 2020 AD and Hall of Fame', 'VIC-*'),
]

# ---------------------------------------------------------------- OUTPUT JSON
summary = OrderedDict()
for prefix, title, _ in SYSTEMS:
    c = Counter(i['priority'] for i in items if i['system'] == prefix)
    summary[prefix] = OrderedDict(name=title, P0=c['P0'], P1=c['P1'], P2=c['P2'], P3=c['P3'], total=sum(c.values()))
tot = Counter(i['priority'] for i in items)

unmapped = OrderedDict(
    units=[r['name'] for r in units_tbl if not r['epoch']],
    improvements=[r['name'] for r in blds_tbl if not r['epoch']],
    wonders=[r['name'] for r in wond_tbl if not r['epoch']] + [f"{r['name']} (only loose analogue: {r['epoch']})" for r in wond_tbl if r['name'] in ("King Richard's Crusade", "J. S. Bach's Cathedral")],
    advances=[r['name'] for r in tech_tbl if not r['epoch'] and r['name'] != 'Plumbing'],
    governments=[],
    civilizations=[c[1] for c in civ_tbl if c[1] not in EPOCH_CIVS],
    difficulty=[d[0] for d in diff_tbl if d[0] not in EPOCH_DIFF],
    specials=[s[0] for s in spec_civ2 if not SPEC_MAP.get(s[0])],
)
mapped_units = {UMAP[k] for k in UMAP if UMAP[k]}
mapped_blds = {BMAP[k] for k in BMAP if BMAP[k]} | {WMAP[k] for k in WMAP if WMAP[k]}
epoch_only = OrderedDict(
    units=[v['name'] for k, v in EU.items() if k not in mapped_units],
    improvements=[v['name'] for k, v in EB.items() if k not in mapped_blds and not v['wonder']],
    wonders=[v['name'] for k, v in EB.items() if k not in mapped_blds and v['wonder']],
    advances=epoch_only_techs,
)

meta = OrderedDict(title='Civilization II feature specification (parity reference for Epoch II)',
                   scope='Civ II 1996 + Multiplayer Gold / Fantastic Worlds-era base rules; excludes scenario-only content and multiplayer networking.',
                   sources='civilization.fandom.com MediaWiki API (Civ2 pages and Module:Data/Civ2/*), plus analyst knowledge; uncertain facts flagged.',
                   epoch_name_semantics='Content items: Epoch II in-game name. Mechanics: hint to the Epoch II field/module that seems related (unverified). null = not identified.', generated='2026-09-25', item_count=len(items), priority_totals=dict(tot))
data = OrderedDict(meta=meta, systems=[OrderedDict(prefix=p, name=t) for p, t, _ in SYSTEMS], summary=summary,
                   defining_experience=[OrderedDict(rank=i + 1, feature=f, ids=ids) for i, (f, ids) in enumerate(DEFINING)],
                   items=items,
                   tables=OrderedDict(units=units_tbl, improvements=blds_tbl, wonders=wond_tbl, advances=tech_tbl, governments=gov_tbl,
                                      terrain=[OrderedDict(zip(['name', 'food', 'shields', 'trade', 'move', 'defence', 'irrigate', 'mine', 'transform', 'specials', 'notes'], t)) for t in terr_tbl],
                                      specials=[OrderedDict(name=s[0], terrain=s[1], food=s[2], shields=s[3], trade=s[4], epoch=(EPOCH_SPECIALS[SPEC_MAP[s[0]]][0] if SPEC_MAP.get(s[0]) else None),
                                                            epoch_yield=(('%d/%d/%d' % EPOCH_SPECIALS[SPEC_MAP[s[0]]][2:]) + ' (bonus added to base)' if SPEC_MAP.get(s[0]) else '')) for s in spec_civ2],
                                      civilizations=[OrderedDict(colour=c[0], name=c[1], leaders=c[2], epoch=(c[1] if c[1] in EPOCH_CIVS else None)) for c in civ_tbl],
                                      difficulty=[OrderedDict(name=d[0], content_base=d[1], ai_squeeze=d[2], barbarian_strength=d[3], start_gold=d[4], turns=d[5], epoch=(d[0] if d[0] in EPOCH_DIFF else None)) for d in diff_tbl]),
                   mapping=OrderedDict(
                       governments={g['name']: g['epoch'] for g in gov_tbl},
                       units={r['name']: r['epoch'] for r in units_tbl},
                       improvements={r['name']: r['epoch'] for r in blds_tbl},
                       wonders={r['name']: r['epoch'] for r in wond_tbl},
                       advances={r['name']: r['epoch'] for r in tech_tbl}),
                   unmapped_civ2=unmapped, epoch_only=epoch_only)
json.dump(data, open(os.path.join(OUT_DIR, 'civ2_spec.json'), 'w'), indent=1, ensure_ascii=False)

# ---------------------------------------------------------------- OUTPUT MD
L = []
def md_table(headers, rows):
    L.append('| ' + ' | '.join(headers) + ' |')
    L.append('|' + '|'.join(['---'] * len(headers)) + '|')
    for r in rows:
        L.append('| ' + ' | '.join('' if v is None else str(v).replace('|', '/').replace('\n', ' ') for v in r) + ' |')
    L.append('')

L.append('# Civilization II: complete feature specification')
L.append('')
L.append('Reference spec for the Epoch II parity audit. Scope: Civ II (1996) plus the Multiplayer Gold / Fantastic Worlds-era base rules. Scenario-only content and multiplayer networking are out of scope.')
L.append('')
L.append('Sources: civilization.fandom.com (MediaWiki API: Civ2 pages and `Module:Data/Civ2/*` data tables) plus analyst knowledge of the game. Rules are summarised in our own words. **(?)** marks facts that are uncertain or where sources disagree; verify these before treating a mismatch as a bug.')
L.append('')
L.append('Machine-readable twin: `docs/spec/civ2_spec.json` (items, tables, Civ II to Epoch II mapping, unmapped lists).')
L.append('')
L.append('**Priorities:** P0 = core loop / defines Civ II; P1 = important depth; P2 = flavour / polish; P3 = obscure, cheat or editor.')
L.append('')
L.append('**Item format:** `ID` title (Epoch: name) [priority] (?): rule. *Accept:* testable acceptance line. For content items (units, buildings, wonders, advances, governments) the Epoch name is the in-game equivalent from `src/game/types.ts`. For mechanics it is only a hint: the Epoch II field or module that appears to implement the rule (for example `shieldCat`, `raptureGrow`). It does not confirm parity; the audit must verify it. No Epoch entry means nothing was identified, not that the feature is missing.')
L.append('')
L.append('## Summary: items per system and priority')
L.append('')
rows = [(p, s['name'], s['P0'], s['P1'], s['P2'], s['P3'], s['total']) for p, s in summary.items()]
rows.append(('**All**', '', tot['P0'], tot['P1'], tot['P2'], tot['P3'], len(items)))
md_table(['Prefix', 'System', 'P0', 'P1', 'P2', 'P3', 'Total'], rows)
L.append(f"Uncertain items (flagged (?)): {sum(1 for i in items if i['uncertain'])}.")
L.append('')
L.append('## The defining experience: 20 things a Civ II veteran would miss first')
L.append('')
for i, (f, ids) in enumerate(DEFINING, 1):
    L.append(f'{i}. {f} ({ids})')
L.append('')

L.append('## Civ II to Epoch II name mapping')
L.append('')
L.append('Built from `src/game/types.ts`. "-" means no Epoch II equivalent was identified. "Diff" compares numbers (A/D/M, cost, HP/FP, prerequisites) against Civ II.')
L.append('')
L.append('### Governments')
L.append('')
md_table(['Civ II', 'Epoch II'], [(g['name'], g['epoch']) for g in gov_tbl])
L.append('### Unmapped Civ II content (no Epoch II equivalent found)')
L.append('')
for k, v in unmapped.items():
    L.append(f"- **{k.capitalize()}:** {', '.join(v) if v else 'none'}")
L.append('')
L.append('### Epoch II content with no Civ II counterpart')
L.append('')
for k, v in epoch_only.items():
    L.append(f"- **{k.capitalize()}:** {', '.join(v) if v else 'none'}")
L.append('')

L.append('## Reference tables')
L.append('')
L.append('### Units')
L.append('')
L.append('HP shown x10 (as in play). Range = air turns of fuel. Hold = cargo slots. Epoch column: A/D/M, cost, HP, FP, prerequisite.')
L.append('')
md_table(['Unit', 'Dom', 'A', 'D', 'M', 'HP', 'FP', 'Cost', 'Rng', 'Hold', 'Requires', 'Obsolete by', 'Upgrades to', 'Notes', 'Epoch II', 'Epoch stats', 'Diff'],
         [(r['name'] + (' (?)' if r['uncertain'] else ''), r['domain'][0], r['att'], r['def_'], r['moves'], r['hp'], r['fp'], r['cost'], r['range'] or '', r['hold'] or '', r['requires'], r['obsolete'], r['upgrade'],
           r['notes'] + (f" (?) {r['uncertain']}" if r['uncertain'] else ''), r['epoch'] or '-', r['epoch_stats'], r['epoch_diff']) for r in units_tbl])
L.append('### City improvements')
L.append('')
md_table(['Improvement', 'Cost', 'Upkeep', 'Requires', 'Needs', 'Effect', 'Notes', 'Epoch II', 'Epoch stats', 'Diff'],
         [(r['name'], r['cost'], r['upkeep'], r['requires'], r['needs_building'], r['effect'], r['notes'], r['epoch'] or '-', r['epoch_stats'], r['epoch_diff']) for r in blds_tbl])
L.append('### Wonders of the World')
L.append('')
md_table(['Wonder', 'Era', 'Cost', 'Requires', 'Obsolete', 'Scope', 'Effect', 'Epoch II', 'Epoch stats / note'],
         [(r['name'], r['era'], r['cost'], r['requires'], r['obsolete'], r['scope'], r['effect'], r['epoch'] or '-', (r['note'] + '; ' if r['note'] else '') + r['epoch_stats']) for r in wond_tbl])
L.append('### Advances')
L.append('')
L.append('AI = AI priority value; Civ = civilised(+)/militaristic(-) modifier (both from rules data).')
L.append('')
md_table(['Advance', 'Era', 'Cat', 'Requires', 'Enables', 'Obsoletes', 'AI', 'Civ', 'Epoch II', 'Epoch requires', 'Diff'],
         [(r['name'], r['epoch_era'], r['category'], r['requires'], r['enables'], r['obsoletes'], r['ai_value'], r['civ_mod'], r['epoch'] or '-', r['epoch_requires'], r['epoch_diff']) for r in tech_tbl])
L.append('### Governments')
L.append('')
md_table(['Government', 'Epoch II', 'Max rate', 'Corruption', 'Free units', 'Settler food', 'Martial law', 'Unhappy from units abroad', 'Trade bonus', 'Tile penalty', 'Celebration', 'Special'],
         [tuple(g.values())[:1] + (g['epoch'],) + tuple(v for k, v in g.items() if k not in ('name', 'epoch')) for g in gov_tbl])
L.append('### Terrain')
L.append('')
L.append('Food/Shield/Trade base yields; (n) = settler-turns of work. Defence multipliers flagged (?) in TER-03.')
L.append('')
md_table(['Terrain', 'F', 'S', 'T', 'Move', 'Defence', 'Irrigate', 'Mine', 'Transform', 'Specials (total F/S/T)', 'Notes', 'Epoch F/S/T/move/def'],
         [t + ((lambda e: f"{e['f']}/{e['s']}/{e['t']}/{e['mv']}/{e['d']}")(ETY[TERR_ID[t[0]]]) if t[0] in TERR_ID and TERR_ID[t[0]] in ETY else ('river overlay' if t[0].startswith('River') else ''),) for t in terr_tbl])
L.append('### Specials')
L.append('')
md_table(['Special', 'Terrain', 'Food', 'Shields', 'Trade', 'Epoch II', 'Epoch bonus'], [(s['name'], s['terrain'], s['food'], s['shields'], s['trade'], s['epoch'] or '-', s['epoch_yield']) for s in data['tables']['specials']])
L.append('Civ II values above are totals for the tile; Epoch II stores bonuses added to the base terrain.')
L.append('')
L.append('### Difficulty')
L.append('')
md_table(['Level', 'Content base', 'AI cost squeeze', 'Barbarian strength', 'Start gold', 'Turns', 'In Epoch II'], [(d[0], d[1], d[2], d[3], d[4], d[5], 'yes' if d[0] in EPOCH_DIFF else 'no') for d in diff_tbl])
L.append('### Civilizations')
L.append('')
md_table(['Colour group', 'Civ', 'Leaders (m / f)', 'In Epoch II'], [(c[0], c[1], c[2], ('yes (' + EPOCH_CIVS[c[1]] + ')') if c[1] in EPOCH_CIVS else 'no') for c in civ_tbl])

L.append('## Feature items by system')
L.append('')
for prefix, title, _ in SYSTEMS:
    its = [i for i in items if i['system'] == prefix]
    L.append(f'### {prefix}: {title} ({len(its)})')
    L.append('')
    if prefix in ('TECH', 'UT', 'BLD', 'WON') or (prefix == 'GEN'):
        # compact table form for entity-heavy systems
        gen_items = [i for i in its if 'table' not in i]
        ent_items = [i for i in its if 'table' in i]
        for i in gen_items:
            ep = f" (Epoch: {i['epoch_name']})" if i['epoch_name'] else ''
            L.append(f"- **{i['id']}** {i['title']}{ep} [{i['priority']}]{' (?)' if i['uncertain'] else ''}: {i['rule']} *Accept:* {i['acceptance']}")
        if gen_items: L.append('')
        if ent_items:
            md_table(['ID', 'Civ II', 'Epoch II', 'Pri', 'Rule', 'Accept'],
                     [(i['id'], i['title'] + (' (?)' if i['uncertain'] else ''), i['epoch_name'] or '-', i['priority'], i['rule'], i['acceptance']) for i in ent_items])
    else:
        for i in its:
            ep = f" (Epoch: {i['epoch_name']})" if i['epoch_name'] else ''
            L.append(f"- **{i['id']}** {i['title']}{ep} [{i['priority']}]{' (?)' if i['uncertain'] else ''}: {i['rule']} *Accept:* {i['acceptance']}")
        L.append('')

L.append('## Notes on sources and disagreements')
L.append('')
for n in [
 'Settlers cost: wiki data table says 40; the original rules file is remembered as 30. Treat 30 as primary, verify.',
 'Sewer System threshold: original rules use size 16 (Aqueduct 8); a wiki list page says 12. Epoch II uses 12.',
 'Pyramids: the original manual text describes +25% shield production in the city; the wiki data table says it acts as a Granary everywhere. Epoch II follows +25% shields.',
 'Terrain defence: wiki infoboxes list Hills 200%, Mountains 300%, Forest/Jungle/Swamp 150%; Epoch II uses 1.5/2/1.25.',
 'Mountain mine: wiki says +1 shield; commonly cited as +2. Verify.',
 'Free unit support under Despotism/Anarchy: some sources say equal to city size, others 3 per city.',
 'Wonder obsolescence: whether expiry needs the owner or any civ to learn the tech is disputed.',
 'Diplomat defence: wiki data 0; the original rules file is remembered as 1.',
 'Superconductor prerequisites: wiki data says Laser + Plastics; the Civ II-derived Freeciv tree uses Nuclear Power + Laser (Epoch II matches the latter).',
 'Epoch II grassland and plains yield 1 base trade; Civ II gives 0 (roads add +1).',
 'Menu hotkeys: taken from the Civ II/MGE menus as remembered; function-key assignments for World reports (F11 Demographics, F12 Spaceships) are uncertain.',
]:
    L.append(f'- {n}')
L.append('')
open(os.path.join(OUT_DIR, 'CIV2_SPEC.md'), 'w').write('\n'.join(L))
print('items', len(items), dict(tot))
for p, s in summary.items(): print(p, s['total'], end='; ')
print()
print('unmapped', json.dumps(unmapped, indent=0))
print('epoch_only', json.dumps(epoch_only, indent=0))
