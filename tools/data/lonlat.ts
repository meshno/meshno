// UTM (ETRS89, the GRS 80 ellipsoid) to longitude and latitude, by Krüger's series. The terms left
// out are far below a millimetre at any place in a country.

const RADIUS = 6378137;
const FLATTENING = 1 / 298.257222101;
const SCALE = 0.9996;
const FALSE_EASTING = 500000;
const DEGREES = 180 / Math.PI;

const n = FLATTENING / (2 - FLATTENING);
const rectifying = (RADIUS / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
const toSphere = [
  n / 2 - (2 / 3) * n ** 2 + (37 / 96) * n ** 3 - n ** 4 / 360,
  n ** 2 / 48 + n ** 3 / 15 - (437 / 1440) * n ** 4,
  (17 / 480) * n ** 3 - (37 / 840) * n ** 4,
  (4397 / 161280) * n ** 4,
];
const toLatitude = [
  2 * n - (2 / 3) * n ** 2 - 2 * n ** 3 + (116 / 45) * n ** 4,
  (7 / 3) * n ** 2 - (8 / 5) * n ** 3 - (227 / 45) * n ** 4,
  (56 / 15) * n ** 3 - (136 / 35) * n ** 4,
  (4279 / 630) * n ** 4,
];

/** Degrees, longitude first. For the northern half of a zone. */
export function fromUtm(zone: number, easting: number, northing: number): [number, number] {
  const north = northing / (SCALE * rectifying);
  const east = (easting - FALSE_EASTING) / (SCALE * rectifying);
  let northSphere = north;
  let eastSphere = east;
  toSphere.forEach((term, i) => {
    const turns = 2 * (i + 1);
    northSphere -= term * Math.sin(turns * north) * Math.cosh(turns * east);
    eastSphere -= term * Math.cos(turns * north) * Math.sinh(turns * east);
  });
  const conformal = Math.asin(Math.sin(northSphere) / Math.cosh(eastSphere));
  let lat = conformal;
  toLatitude.forEach((term, i) => {
    lat += term * Math.sin(2 * (i + 1) * conformal);
  });
  const lon = Math.atan2(Math.sinh(eastSphere), Math.cos(northSphere));
  return [zone * 6 - 183 + lon * DEGREES, lat * DEGREES];
}
