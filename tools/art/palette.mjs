/** Ramps run dark to light. ART_GUIDE.md documents them. */
export const INK = '#0b1a24';
export const RAMPS = {
  salt: ['#6f868e', '#90a6ab', '#b7c7c7', '#d5dfdc', '#f3f6f0'],
  rock: ['#122a35', '#1c3d49', '#2a5560', '#3d6f78', '#5b9096'],
  water: ['#062630', '#0c3a46', '#17606c', '#2f8f95', '#7fd0cb'],
  orange: ['#6e2a0c', '#b84a0c', '#ee6a14', '#ff8f33', '#ffc27a'],
  teal: ['#0a3440', '#125260', '#1f7f88', '#39a9aa', '#8fdcd2'],
  suit: ['#5a6a70', '#8a9a9c', '#b9c6c2', '#dfe6de', '#ffffff'],
  steel: ['#26343d', '#3d4e58', '#5f727b', '#8fa2a9', '#cfdadc'],
  dark: ['#0e1a21', '#18262e', '#26363f', '#374a54', '#526973'],
  rust: ['#3a1a10', '#62301a', '#8f4b26', '#b56a38', '#d99a5e'],
  brass: ['#5b3c12', '#8f6420', '#c2913a', '#e6bd62', '#fbe6a6'],
  glass: ['#062630', '#0c3a46', '#155565', '#3c98a0', '#d9f6ee'],
  wood: ['#38261a', '#5a3d28', '#7f5a3b', '#a27a52', '#c9a478'],
  lamp: ['#ffd873', '#ffe79c', '#fff3c4', '#fffbe6', '#ffffff'],
  eye: ['#d11f2f', '#ff3b3b', '#ff6a4d', '#ff9c70', '#ffe0c0'],
  crystal: ['#2aa7a5', '#4fd0c6', '#86eadb', '#bff8ec', '#ffffff'],
  iron: ['#15181f', '#242934', '#383e4b', '#565d6b', '#838b98'],
  brick: ['#1e1212', '#33201d', '#4b2f28', '#694538', '#8c6350'],
  coal: ['#0a0b0f', '#14161c', '#20232b', '#323640', '#59606d'],
  shale: ['#12121c', '#1e1f30', '#2f3048', '#474a68', '#6f7495'],
  fungus: ['#12603e', '#1c8f5c', '#35c77c', '#7cf0a2', '#c9ffd4'],
  violet: ['#4a28a0', '#6a3fd0', '#8d62f0', '#b28cff', '#e2d2ff'],
  ember: ['#8a3a08', '#c25410', '#ee6a14', '#ff8f33', '#ffb45a'],
  aqua: ['#0f5a60', '#1f8d90', '#2aa7a5', '#4fd0c6', '#86eadb'],
  ice: ['#0d1630', '#182848', '#2a4470', '#4d739f', '#9fc4dc'],
  night: ['#0a0c1c', '#131730', '#1f2547', '#323a68', '#565f95'],
  glare: ['#7a5cf0', '#a78bff', '#cdbcff', '#eee6ff', '#ffffff'],
  hot: ['#d94a0a', '#ff7a1a', '#ffa63d', '#ffd873', '#fff6d0'],
};
/** These ramps light themselves: they are copied to the matching _glow frame. */
export const EMISSIVE = new Set(['lamp', 'eye', 'crystal', 'hot', 'fungus', 'violet', 'glare', 'ember', 'aqua']);
