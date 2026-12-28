// Static palette derived from ESPN team primary/alternate colors (US NFL/NBA, Dec 28 2026).
// Brightness adaptations are presentation-only; neutral outcomes and existing hot/cold FX are separate.
(function(g){
const teams = {
  "nfl": {
    "ARI": {
      "id": "22",
      "source": [
        "a40227",
        "ffffff"
      ],
      "primary": "#fd406b",
      "secondary": "#d8e1eb"
    },
    "ATL": {
      "id": "1",
      "source": [
        "a71930",
        "000000"
      ],
      "primary": "#f45a73",
      "secondary": "#d8e1eb"
    },
    "BAL": {
      "id": "33",
      "source": [
        "29126f",
        "000000"
      ],
      "primary": "#7349f3",
      "secondary": "#d8e1eb"
    },
    "BUF": {
      "id": "2",
      "source": [
        "00338d",
        "d50a0a"
      ],
      "primary": "#3d83ff",
      "secondary": "#f97575"
    },
    "CAR": {
      "id": "29",
      "source": [
        "0085ca",
        "000000"
      ],
      "primary": "#5ac7ff",
      "secondary": "#d8e1eb"
    },
    "CHI": {
      "id": "3",
      "source": [
        "0b1c3a",
        "e64100"
      ],
      "primary": "#4987f3",
      "secondary": "#ff9c75"
    },
    "CIN": {
      "id": "4",
      "source": [
        "fb4f14",
        "000000"
      ],
      "primary": "#fd9a78",
      "secondary": "#d8e1eb"
    },
    "CLE": {
      "id": "5",
      "source": [
        "472a08",
        "ff3c00"
      ],
      "primary": "#f3a549",
      "secondary": "#ff9675"
    },
    "DAL": {
      "id": "6",
      "source": [
        "002a5c",
        "b0b7bc"
      ],
      "primary": "#58a9ff",
      "secondary": "#e1e9ee"
    },
    "DEN": {
      "id": "7",
      "source": [
        "0a2343",
        "fc4c02"
      ],
      "primary": "#ff7a38",
      "secondary": "#61a5ff"
    },
    "DET": {
      "id": "8",
      "source": [
        "0076b6",
        "bbbbbb"
      ],
      "primary": "#46beff",
      "secondary": "#d8e1eb"
    },
    "GB": {
      "id": "9",
      "source": [
        "204e32",
        "ffb612"
      ],
      "primary": "#49f38c",
      "secondary": "#ffd575"
    },
    "HOU": {
      "id": "34",
      "source": [
        "021018",
        "eb0028"
      ],
      "primary": "#49b5f3",
      "secondary": "#ff758d"
    },
    "IND": {
      "id": "11",
      "source": [
        "003b75",
        "ffffff"
      ],
      "primary": "#3d9fff",
      "secondary": "#d8e1eb"
    },
    "JAX": {
      "id": "30",
      "source": [
        "007487",
        "d7a22a"
      ],
      "primary": "#35f4d7",
      "secondary": "#ffcd52"
    },
    "KC": {
      "id": "12",
      "source": [
        "e31837",
        "ffb612"
      ],
      "primary": "#f77e90",
      "secondary": "#ffd575"
    },
    "LV": {
      "id": "13",
      "source": [
        "000000",
        "a5acaf"
      ],
      "primary": "#a7b6c8",
      "secondary": "#f5f6fa"
    },
    "LAC": {
      "id": "24",
      "source": [
        "0080c6",
        "ffc20e"
      ],
      "primary": "#56c3ff",
      "secondary": "#ffdc75"
    },
    "LAR": {
      "id": "14",
      "source": [
        "003594",
        "ffd100"
      ],
      "primary": "#3d83ff",
      "secondary": "#ffe675"
    },
    "MIA": {
      "id": "15",
      "source": [
        "008e97",
        "fc4c02"
      ],
      "primary": "#3df3ff",
      "secondary": "#fe9f76"
    },
    "MIN": {
      "id": "16",
      "source": [
        "4f2683",
        "ffc62f"
      ],
      "primary": "#9449f3",
      "secondary": "#ffd975"
    },
    "NE": {
      "id": "17",
      "source": [
        "002a5c",
        "c60c30"
      ],
      "primary": "#3d96ff",
      "secondary": "#f66b86"
    },
    "NO": {
      "id": "18",
      "source": [
        "d3bc8d",
        "000000"
      ],
      "primary": "#f7cf7e",
      "secondary": "#d8e1eb"
    },
    "NYG": {
      "id": "19",
      "source": [
        "003c7f",
        "c9243f"
      ],
      "primary": "#3d99ff",
      "secondary": "#f77e91"
    },
    "NYJ": {
      "id": "20",
      "source": [
        "115740",
        "ffffff"
      ],
      "primary": "#49f3bb",
      "secondary": "#d8e1eb"
    },
    "PHI": {
      "id": "21",
      "source": [
        "06424d",
        "000000"
      ],
      "primary": "#49d9f3",
      "secondary": "#d8e1eb"
    },
    "PIT": {
      "id": "23",
      "source": [
        "000000",
        "ffb612"
      ],
      "primary": "#ffd575",
      "secondary": "#a7b6c8"
    },
    "SF": {
      "id": "25",
      "source": [
        "aa0000",
        "b3995d"
      ],
      "primary": "#ff3d3d",
      "secondary": "#f7d27e"
    },
    "SEA": {
      "id": "26",
      "source": [
        "002a5c",
        "69be28"
      ],
      "primary": "#3d96ff",
      "secondary": "#b2f77e"
    },
    "TB": {
      "id": "27",
      "source": [
        "bd1c36",
        "3e3a35"
      ],
      "primary": "#f67287",
      "secondary": "#d8e1eb"
    },
    "TEN": {
      "id": "10",
      "source": [
        "4495d2",
        "001532"
      ],
      "primary": "#7ec3f7",
      "secondary": "#3d8fff"
    },
    "WSH": {
      "id": "28",
      "source": [
        "5a1414",
        "ffb612"
      ],
      "primary": "#f34949",
      "secondary": "#ffd575"
    }
  },
  "nba": {
    "ATL": {
      "id": "1",
      "source": [
        "c8102e",
        "fdb927"
      ],
      "primary": "#f67187",
      "secondary": "#fed377"
    },
    "BOS": {
      "id": "2",
      "source": [
        "008348",
        "ffffff"
      ],
      "primary": "#48fa91",
      "secondary": "#e9f6ed"
    },
    "BKN": {
      "id": "17",
      "source": [
        "000000",
        "ffffff"
      ],
      "primary": "#a7b6c8",
      "secondary": "#f5f6fa"
    },
    "CHA": {
      "id": "30",
      "source": [
        "008ca8",
        "1d1060"
      ],
      "primary": "#3ddfff",
      "secondary": "#6549f3"
    },
    "CHI": {
      "id": "4",
      "source": [
        "ce1141",
        "000000"
      ],
      "primary": "#f67798",
      "secondary": "#d8e1eb"
    },
    "CLE": {
      "id": "5",
      "source": [
        "860038",
        "bc945c"
      ],
      "primary": "#ff3d8e",
      "secondary": "#f7c47e"
    },
    "DAL": {
      "id": "6",
      "source": [
        "0064b1",
        "bbc4ca"
      ],
      "primary": "#41acff",
      "secondary": "#d8e1eb"
    },
    "DEN": {
      "id": "7",
      "source": [
        "0e2240",
        "fec524"
      ],
      "primary": "#498df3",
      "secondary": "#fedb76"
    },
    "DET": {
      "id": "8",
      "source": [
        "1d428a",
        "c8102e"
      ],
      "primary": "#4983f3",
      "secondary": "#f67187"
    },
    "GSW": {
      "id": "9",
      "source": [
        "fdb927",
        "1d428a"
      ],
      "primary": "#fed377",
      "secondary": "#4983f3"
    },
    "HOU": {
      "id": "10",
      "source": [
        "ce0e2d",
        "000000"
      ],
      "primary": "#f6758a",
      "secondary": "#d8e1eb"
    },
    "IND": {
      "id": "11",
      "source": [
        "0c2340",
        "ffd520"
      ],
      "primary": "#4994f3",
      "secondary": "#ffe575"
    },
    "LAC": {
      "id": "12",
      "source": [
        "12173f",
        "c8102e"
      ],
      "primary": "#495cf3",
      "secondary": "#f67187"
    },
    "LAL": {
      "id": "13",
      "source": [
        "552583",
        "fdb927"
      ],
      "primary": "#a049f3",
      "secondary": "#fed377"
    },
    "MEM": {
      "id": "29",
      "source": [
        "5d76a9",
        "12173f"
      ],
      "primary": "#7ea5f7",
      "secondary": "#495cf3"
    },
    "MIA": {
      "id": "14",
      "source": [
        "98002e",
        "000000"
      ],
      "primary": "#ff3d78",
      "secondary": "#d8e1eb"
    },
    "MIL": {
      "id": "15",
      "source": [
        "00471b",
        "eee1c6"
      ],
      "primary": "#3dff87",
      "secondary": "#f7cf7e"
    },
    "MIN": {
      "id": "16",
      "source": [
        "266092",
        "79bc43"
      ],
      "primary": "#53a9f4",
      "secondary": "#b4f77e"
    },
    "NOP": {
      "id": "3",
      "source": [
        "0a2240",
        "b4975a"
      ],
      "primary": "#4995f3",
      "secondary": "#f7d07e"
    },
    "NYK": {
      "id": "18",
      "source": [
        "1d428a",
        "f58426"
      ],
      "primary": "#4983f3",
      "secondary": "#f9b47b"
    },
    "OKC": {
      "id": "25",
      "source": [
        "007ac1",
        "ef3b24"
      ],
      "primary": "#51bfff",
      "secondary": "#f78b7e"
    },
    "ORL": {
      "id": "19",
      "source": [
        "0150b5",
        "9ca0a3"
      ],
      "primary": "#4797fe",
      "secondary": "#d8e1eb"
    },
    "PHI": {
      "id": "20",
      "source": [
        "1d428a",
        "e01234"
      ],
      "primary": "#4983f3",
      "secondary": "#f77e92"
    },
    "PHX": {
      "id": "21",
      "source": [
        "29127a",
        "e56020"
      ],
      "primary": "#6f49f3",
      "secondary": "#f7a57e"
    },
    "POR": {
      "id": "22",
      "source": [
        "e03a3e",
        "000000"
      ],
      "primary": "#f77e80",
      "secondary": "#d8e1eb"
    },
    "SAC": {
      "id": "23",
      "source": [
        "5a2d81",
        "6a7a82"
      ],
      "primary": "#a449f3",
      "secondary": "#d8e1eb"
    },
    "SAS": {
      "id": "24",
      "source": [
        "000000",
        "c4ced4"
      ],
      "primary": "#7ec9f7",
      "secondary": "#a7b6c8"
    },
    "TOR": {
      "id": "28",
      "source": [
        "d91244",
        "000000"
      ],
      "primary": "#f77e9c",
      "secondary": "#d8e1eb"
    },
    "UTA": {
      "id": "26",
      "source": [
        "4e008e",
        "79a3dc"
      ],
      "primary": "#a83dff",
      "secondary": "#7eb1f7"
    },
    "WAS": {
      "id": "27",
      "source": [
        "e31837",
        "002b5c"
      ],
      "primary": "#f77e90",
      "secondary": "#3d98ff"
    }
  }
};
const alias={nfl:{WAS:'WSH',JAC:'JAX',LA:'LAR',LVR:'LV'},nba:{GS:'GSW',NO:'NOP',NY:'NYK',SA:'SAS',UTAH:'UTA',WSH:'WAS',BRK:'BKN',PHO:'PHX'}};
function palette(league,t={}){
 const l=String(league).toLowerCase(),set=teams[l];if(!set)return null;
 const id=String(t.id||''),raw=String(t.abbr||t.abbreviation||'').toUpperCase(),code=alias[l]?.[raw]||raw;
 const byId=id?Object.values(set).find(x=>x.id===id):null;
 const selected=byId||set[code];if(!selected)return null;
 return {primary:selected.primary,secondary:selected.secondary,edge:selected.primary+'80'};
}
function apply(node,league,team){
 const p=palette(league,team);
 if(!node||!p)return false;
 node.classList.add('neon-wing');
 node.style.setProperty('--neon-primary',p.primary);node.style.setProperty('--neon-secondary',p.secondary);node.style.setProperty('--neon-edge',p.edge);
 return true;
}
g.ManCaveWingNeon=Object.freeze({palette,apply});
})(globalThis);
