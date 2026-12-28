import assert from 'node:assert/strict';import {primaryVenues} from './stadium-venue-catalog-v1.mjs';import {reviewLegacyVenue,coverage} from './stadium-review-art-map.mjs';
for(const l of ['NFL','NBA']){
 const rows=primaryVenues[l],known=coverage()[l];assert.equal(new Set(known).size,l==='NFL'?32:30);
 for(const [code,venue] of rows){const hit=reviewLegacyVenue(l,venue,'',code);assert.ok(hit?.url,code+' '+venue);assert.ok(hit.kind==='legacy-artwork');}
 console.log(l,rows.length,'current catalog teams resolve to existing approved legacy art.');
}
assert.equal(reviewLegacyVenue('NFL','MetLife Stadium','','NYG').abbr,'NYG');
assert.equal(reviewLegacyVenue('NFL','MetLife Stadium','','NYJ').abbr,'NYJ');
assert.equal(reviewLegacyVenue('NFL','SoFi Stadium','','LAC').abbr,'LAC');
assert.equal(reviewLegacyVenue('NFL','SoFi Stadium','','LAR').abbr,'LAR');
assert.equal(reviewLegacyVenue('NBA','Chase Center','','GSW').abbr,'GS');
assert.equal(reviewLegacyVenue('NBA','Toyota Center','Houston, TX','HOU').archiveHomeArt,true);
assert.equal(reviewLegacyVenue('NFL','NRG Stadium','Houston, TX','HOU').archiveHomeArt,true);
assert.equal(reviewLegacyVenue('NFL','NRG Stadium','Dallas, TX','HOU'),null);
assert.equal(reviewLegacyVenue('NBA','Toyota Center','San Francisco, CA','HOU'),null);
assert.equal(reviewLegacyVenue('WNBA','Gainbridge Fieldhouse','','IND'),null);
console.log('10 additional shared venue, alias and no-cross-league assertions passed');
