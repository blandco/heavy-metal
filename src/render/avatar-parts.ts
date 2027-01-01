import type { PieceFrame } from './combine';

interface PartFile {
  size: number;
  /** Width, height and offset of each frame. */
  frames: Record<string, [number, number, number]>;
}

/** An avatar or trophy, drawn apart from everything else. */
export class Part {
  constructor(private readonly file: PartFile, private readonly data: Uint8Array) {}

  get frames(): string[] {
    return Object.keys(this.file.frames);
  }

  frame(name: string): PieceFrame | null {
    const at = this.file.frames[name];
    return at ? { w: at[0], h: at[1], offset: at[2], size: this.file.size, data: this.data } : null;
  }
}

const loading = new Map<string, Promise<Part>>();

/** Fetched once. A failure is forgotten, so the next request tries again. */
export function loadPart(name: string): Promise<Part> {
  let part = loading.get(name);
  if (!part) {
    part = fetchPart(name);
    loading.set(name, part);
    part.catch(() => loading.delete(name));
  }
  return part;
}

async function fetchPart(name: string): Promise<Part> {
  const get = async (ext: string) => {
    const response = await fetch(`atlases/avatars/${name}.${ext}`);
    if (!response.ok) throw new Error(`Could not load ${name}.${ext}: ${response.status}`);
    return response;
  };
  const [file, packed] = await Promise.all([get('json').then((r) => r.json() as Promise<PartFile>), get('bin').then((r) => r.blob())]);
  const data = new Uint8Array(await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  if (data.length !== file.size * 9) throw new Error(`${name}.bin does not match ${name}.json`);
  return new Part(file, data);
}
