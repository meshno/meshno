// Records the regions meshguide.dk gives, by its own code, for places in Denmark (chapter 03).
// The source is a copy in `.reference/meshguide`, as the README says. To run:
// node tools/meshguide.ts > test/meshguide.json

type Dataset = { regions: object; postnumre: object };
const source = new URL('../.reference/meshguide/', import.meta.url);
const { loadData } = (await import(new URL('tools/data.js', source).href)) as {
  loadData: () => { regions: object; postnumreFiles: object[] };
};
const { buildDataset, scopesForPoint } = (await import(new URL('lib/scopes.js', source).href)) as {
  buildDataset: (regions: object, postnumre: object[]) => Dataset;
  scopesForPoint: (data: Dataset, lat: number, lon: number) => { scopes: string[] };
};

const { regions, postnumreFiles } = loadData();
const data = buildDataset(regions, postnumreFiles);
const abroad = ['se12', 'oresund'];

// The same places every time.
let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const between = (low: number, high: number) => Number((low + random() * (high - low)).toFixed(5));

const places: { lat: number; lon: number; regions: string[] }[] = [];
const add = (lat: number, lon: number) => {
  places.push({ lat, lon, regions: scopesForPoint(data, lat, lon).scopes });
};
const inDenmark = (lat: number, lon: number) =>
  scopesForPoint(data, lat, lon).scopes.some((name) => !abroad.includes(name));
const pick = (wanted: (lat: number, lon: number) => boolean) => {
  for (;;) {
    const [lat, lon] = [between(54.5, 57.9), between(7.9, 15.3)];
    if (wanted(lat, lon)) {
      add(lat, lon);
      return;
    }
  }
};

// Copenhagen, Helsingør, Odense, Stevns, Aarhus, Randers, Rønne, Esbjerg.
add(55.6761, 12.5683);
add(56.036, 12.613);
add(55.4, 10.39);
add(55.2917, 12.2329);
add(56.1567, 10.2108);
add(56.46, 10.04);
add(55.1, 14.7);
add(55.476, 8.459);
for (const name of Object.keys(data.regions))
  pick((lat, lon) => inDenmark(lat, lon) && scopesForPoint(data, lat, lon).scopes.includes(name));
while (places.length < 200) pick(inDenmark);

const lines = places.map((place) => `  ${JSON.stringify(place)}`).join(',\n');
console.log(`[\n${lines}\n]`);
