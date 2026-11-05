export const YEAR = 2026;
export const PLANTED_PROBLEMS = 4;
export const POBLACION_STREETS = ["Aguinaldo St.", "Bonifacio St.", "Luna St.", "Burgos St.", "Jacinto St."];

const DAY = 864e5;
const reports = [];
let nextId = 0;

function add(month, day, text, resolvedAfterDays, planted) {
  const date = new Date(YEAR, month - 1, day);
  reports.push({
    id: ++nextId,
    date,
    text,
    resolvedAt: resolvedAfterDays ? new Date(date.getTime() + resolvedAfterDays * DAY) : null,
    planted,
  });
}

function planted(entries, lag, resolvedCount) {
  entries.forEach(([m, d, t], i) => add(m, d, t, i < resolvedCount ? lag : null, true));
}

planted([
  [1, 8, "Baha na naman dito harap ng palengke!"],
  [3, 14, "Flooding near the market, cars can’t pass"],
  [6, 5, "Tubig umaakyat sa kalsada sa may Mabini"],
  [9, 12, "Binabaha ulit ang Mabini St., hanggang tuhod"],
  [10, 21, "Flood sa palengke area, please check the drainage"],
], 4, 4);
planted([
  [2, 3, "Patay ang ilaw sa Rizal Ave. malapit sa covered court"],
  [4, 18, "Streetlight out near the covered court, very dark"],
  [7, 9, "Madilim sa Rizal, walang ilaw sa may covered court"],
  [10, 15, "Walang ilaw ulit sa covered court Rizal Ave."],
], 3, 3);
planted([
  [1, 22, "May lubak sa Quezon Blvd. sa tapat ng Del Pilar"],
  [4, 2, "Pothole on Quezon Blvd., motorcycles swerving"],
  [7, 20, "Butas na naman sa kalsada, Quezon corner Del Pilar"],
  [10, 8, "Lumalaki ulit ang lubak sa Quezon Blvd."],
], 5, 3);
planted([
  [3, 10, "Tambak na basura sa tabi ng barangay hall, Purok 5"],
  [6, 28, "Garbage piling up beside the brgy hall again"],
  [10, 1, "Basura ulit sa Purok 5, hindi nahahakot"],
], 3, 2);

add(3, 5, "Baradong kanal sa Purok 3, umaapaw", 4, false);

const TEMPLATE = {
  flood: "Baha sa ", light: "Patay ang ilaw sa ", pothole: "May lubak sa ", garbage: "Tambak na basura sa ",
  drain: "Baradong kanal sa ", noise: "Ingay ng videoke gabi-gabi sa ", dogs: "Mga asong gala sa ", sign: "Sirang karatula sa ",
};
const KINDS = Object.keys(TEMPLATE);
POBLACION_STREETS.forEach((street, s) => {
  KINDS.forEach((kind, k) => {
    const n = s * 8 + k;
    add(1 + (n % 10), 1 + ((n * 3) % 27), TEMPLATE[kind] + street, 3, false);
  });
});

for (let k = 0; k < 30; k++) {
  add(1 + (k % 10), 2 + ((k * 5) % 26), TEMPLATE[KINDS[k % 8]] + "Sitio " + (k + 1), 4, false);
}

export { reports };
