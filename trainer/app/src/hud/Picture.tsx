import { memo } from "react";

const palette = {
  ember: ["#ffc447", "#b22b09", "#330911"],
  blood: ["#ff8471", "#ae1027", "#280d24"],
  tide: ["#8cf9fb", "#097091", "#0a183d"],
  dusk: ["#dcc0ff", "#6940bc", "#1e103a"],
  moss: ["#d5ff53", "#41851b", "#042719"],
  sand: ["#ffe08d", "#ab6c26", "#371d19"],
  steel: ["#e1f6ff", "#5681ad", "#101a30"],
};

type Art = [keyof typeof palette, string, string];
const art: Record<string, Art> = {
  "Reckless Swings": [
    "ember",
    "M3 32L25 9 22 5 35 3 36 15 31 12 8 37ZM6 5L16 6 13 10 36 32 32 37 9 15 5 18Z",
    "M6 32L30 8M12 9L31 29",
  ],
  Bloodrage: ["blood", "M22 2L4 22 16 22 11 38 36 14 23 14 31 2Z", "M21 9L12 19M23 19H29L19 29"],
  Intercept: [
    "ember",
    "M2 31L22 13 9 12 38 3 26 30 25 19 6 36ZM1 22L15 16 5 24ZM15 39L25 27 22 36Z",
    "M10 29L31 10",
  ],
  "Berserker Rage": [
    "ember",
    "M19 38C-1 35 4 22 4 16L10 21Q8 11 21 1Q20 9 27 17L31 11Q43 34 19 38Z",
    "M19 36Q9 31 20 18Q22 26 26 25Q29 32 19 36Z",
  ],
  "Death Wish": [
    "dusk",
    "M12 35L10 27Q-3 19 8 8Q20 -3 32 8Q43 19 30 27L28 35ZM8 13L17 18Q8 26 8 13ZM32 13L23 18Q32 26 32 13ZM20 22L17 27H23Z",
    "M16 5L12 10M16 35V30M21 35V30M26 35V30",
  ],
  Recklessness: [
    "blood",
    "M3 7L15 14 20 2 25 14 37 7 33 29 20 38 7 29ZM9 17L17 21 16 25 10 23ZM31 17L23 21 24 25 30 23Z",
    "M20 13V31M8 12L13 16M32 12L27 16",
  ],
  "Sunder Armor": [
    "sand",
    "M4 8L18 3 13 15 19 19 12 24 16 36Q3 29 4 8ZM25 3L36 8Q36 28 21 36L25 23 21 19 27 14 23 11Z",
    "M9 12L9 19 12 26M31 11L30 21",
  ],
  "Demoralizing Shout": [
    "moss",
    "M4 6L21 12 28 3 31 15 37 20 31 26 28 36 21 28 4 33 11 20ZM16 15L14 23 20 20ZM23 16L22 22 27 19Z",
    "M8 7L13 13M7 31L13 27M18 25H25",
  ],
  Hamstring: [
    "sand",
    "M2 30Q24 16 34 2L38 14Q23 29 2 30ZM10 6L16 3 33 35 26 37Z",
    "M9 27L34 10M28 30L31 35",
  ],
  Rend: [
    "blood",
    "M3 30L12 10 19 3 13 24ZM10 35L20 12 27 6 20 28ZM20 38L29 16 37 9 30 31Z",
    "M7 25L13 14M14 31L22 15M24 32L31 19",
  ],
  "Battle Shout": [
    "dusk",
    "M6 5H11V37H6ZM11 6Q17 1 26 6L37 5 31 14 37 21Q29 26 23 21Q16 17 11 22Z",
    "M17 7L19 16 24 10M8 7V32",
  ],
  Flurry: [
    "steel",
    "M2 20Q12 8 27 3L19 12ZM2 29Q19 11 38 8L26 20ZM9 37Q25 22 38 22L32 30Z",
    "M10 25L30 14M20 31L31 27",
  ],
  Enrage: [
    "ember",
    "M2 3L11 11 20 8 28 11 38 3 34 20 28 31 20 38 10 29 5 18ZM10 16L18 20 12 22ZM30 16L22 20 28 22ZM15 27L20 25 25 27 20 32Z",
    "M8 11L12 14M32 11L28 14",
  ],
  Bloodthirst: [
    "blood",
    "M20 2C18 11 6 17 6 25A14 13 0 0 0 34 25C34 17 22 10 20 2Z",
    "M17 16Q5 28 17 33M21 8L23 12",
  ],
  Whirlwind: [
    "tide",
    "M1 19C5 -1 37 -1 38 15Q38 26 19 28Q5 26 12 16Q16 12 25 14Q12 18 20 22Q36 18 29 12Q19 4 1 19ZM2 22Q15 41 37 24Q12 51 2 22Z",
    "M11 9Q31 0 34 16M24 24L29 22",
  ],
  "Heroic Strike": [
    "ember",
    "M2 35L11 25 5 18 10 17 15 20 29 5 38 2 35 12 20 25 23 30 21 35 15 29 6 39Z",
    "M14 26L34 6M9 21L20 30",
  ],
  Cleave: [
    "moss",
    "M6 35L23 7 28 9 11 38ZM11 4Q20 11 33 8L38 19Q21 22 5 11Z",
    "M9 10Q19 16 34 16M10 34L17 22",
  ],
  Execute: [
    "blood",
    "M6 3L14 7 35 34 31 38 8 13ZM34 3L26 7 5 34 9 38 32 13Z",
    "M10 9L30 33M30 9L10 33",
  ],
  Pummel: [
    "sand",
    "M10 36L4 21 9 9 14 9 17 4 22 4 24 6 30 6 35 13 33 26 24 37Z",
    "M14 11L12 18 26 19 28 15M20 6L18 17M8 24L18 24 23 31",
  ],
  Overpower: [
    "tide",
    "M3 24L20 3 37 24 20 16ZM5 34L20 21 35 34 20 29Z",
    "M13 16L20 8 28 17M14 30L20 25",
  ],
  "Battle Stance": [
    "ember",
    "M4 34L15 12 11 10 27 3 37 8 23 16 19 15 10 38ZM4 9L10 5 36 31 31 36Z",
    "M20 9L27 6M7 34L16 18M22 20L32 31",
  ],
  "Defensive Stance": [
    "steel",
    "M20 2L36 8Q38 28 20 38Q2 28 4 8ZM20 10L11 14 20 29 30 14Z",
    "M7 10L20 6 29 9M20 12V22",
  ],
  "Berserker Stance": [
    "tide",
    "M3 6L15 13 20 5 25 13 37 6 32 26 24 21 20 36 16 21 8 26ZM10 14L15 17 12 20ZM30 14L25 17 28 20Z",
    "M20 11V23M8 12L10 17M32 12L30 17",
  ],
  Berserking: [
    "moss",
    "M5 32L2 11 11 20 14 8 20 14 28 2 33 21 38 14 33 33 22 38Z",
    "M9 26L17 20 20 29 28 16M14 32H25",
  ],
  "Blood Fury": [
    "blood",
    "M4 23L8 7 17 16 21 2 26 14 36 7 32 31 20 37 9 32Z",
    "M12 23L19 30 29 19",
  ],
  "Elune's Light": [
    "dusk",
    "M27 3Q6 18 33 31Q14 44 5 25Q-2 5 27 3ZM28 8L31 14 38 16 31 18 29 26 26 18 20 16 26 14Z",
    "M11 12Q3 25 19 31",
  ],
  "Deep Wounds": [
    "blood",
    "M2 18L13 9 16 15 36 3 22 20 18 16ZM25 19Q8 37 24 37Q39 34 25 19Z",
    "M11 14L14 12M23 27L21 31",
  ],
  "Heart of Wyrmthalak": [
    "ember",
    "M20 37L4 21Q-1 8 11 5L20 10 29 5Q43 10 34 23ZM20 15L13 22 20 29 27 22Z",
    "M9 18Q7 11 14 11M29 24L24 30",
  ],
  "Darkmoon Card: Maelstrom": [
    "tide",
    "M5 9L29 2 37 31 12 38ZM13 20Q18 9 28 15L24 19 29 21Q24 31 15 27L20 22Z",
    "M11 14L12 19M17 33L28 30",
  ],
  "Linken's Boomerang": ["sand", "M3 18L28 3 37 9 24 37 21 29 25 15 9 21Z", "M11 15L28 7 32 10"],
  "Blackhand's Breadth": [
    "steel",
    "M8 33L3 16 10 20 9 7 14 6 17 16 19 3 24 3 24 16 29 6 34 9 30 22 37 17 34 30 22 37Z",
    "M11 24L18 29 26 21",
  ],
  "Rapid Regeneration": ["moss", "M14 4H26V14H36V26H26V36H14V26H4V14H14Z", "M18 8V18H8M23 22H32"],
  Cross: [
    "steel",
    "M5 10L10 5 20 14 30 5 35 10 26 20 35 30 30 35 20 26 10 35 5 30 14 20Z",
    "M10 11L29 30",
  ],
  FindMob: [
    "blood",
    "M16 3H24V8Q32 9 32 16H38V24H32Q31 31 24 32V38H16V32Q9 31 8 24H2V16H8Q9 9 16 8ZM12 20A8 8 0 1 0 28 20A8 8 0 1 0 12 20",
    "M20 16V24M16 20H24",
  ],
  "Find Minerals": [
    "sand",
    "M3 29L24 9 29 13 8 35ZM9 3Q33 -1 36 29Q25 10 9 3Z",
    "M13 5L24 9M9 29L19 19",
  ],
  Helm: [
    "steel",
    "M3 21Q3 1 20 3Q37 5 37 21L32 35 25 31 27 22H13L15 31 8 35ZM17 15H24L21 7Z",
    "M8 16L11 11M13 18H31",
  ],
  Gadget: [
    "tide",
    "M15 2H25L27 9 35 10 38 21 31 25 30 35 20 38 14 31 5 32 2 22 9 16 7 8ZM12 20A8 8 0 1 0 28 20A8 8 0 1 0 12 20",
    "M9 18Q12 9 21 9M29 24L24 30",
  ],
  Hearthstone: [
    "steel",
    "M3 22L9 10 26 4 36 13 37 27 26 35 10 33ZM13 24L17 14 28 13 23 23 25 17 19 18 18 23Z",
    "M12 27L22 30 29 24",
  ],
  "Deep Fried Plantains": [
    "sand",
    "M3 14Q19 31 35 6Q35 33 11 31ZM7 8Q18 16 29 4Q23 22 10 17Z",
    "M11 24Q21 28 30 16",
  ],
  "Whipper Root Tuber": [
    "moss",
    "M20 3L34 11 37 24 22 37 7 32 3 17ZM14 17L20 11 25 18 21 27Z",
    "M9 18L11 14 17 9M24 30L30 22",
  ],
  stopcasting: ["sand", "M11 3H29L37 11V29L29 37H11L3 29V11ZM10 17V23H30V17Z", "M8 12L13 7H24"],
  "Heavy Runecloth Bandage": [
    "steel",
    "M3 22L21 4 30 5 37 13 35 20 17 37 8 36 3 30ZM23 12L29 10 31 15 28 18Z",
    "M8 20L20 31M14 14L26 25",
  ],
  Flask: [
    "blood",
    "M14 3H26V8H24V15L35 24Q38 37 26 37H14Q2 37 5 24L16 15V8H14Z",
    "M11 30L12 26 17 22M14 6H24",
  ],
  Charge: [
    "ember",
    "M7 15L22 12 29 32 13 37ZM18 13L28 9 36 29 28 32ZM6 4L12 8 20 3 16 12 10 14Z",
    "M13 18L17 29M26 13L30 23",
  ],
  "Shoot Crossbow": [
    "steel",
    "M3 29L24 10 30 15 9 37ZM3 5Q35 6 35 37Q26 15 3 5Z",
    "M9 29L29 9M24 10L33 6 30 13",
  ],
  "Mount 38": [
    "moss",
    "M8 35Q15 21 7 18L14 5 20 10 32 3 29 14 37 23 30 30 21 25 22 36Z",
    "M11 19L15 14M25 17H27",
  ],
  "Diamond Flask": [
    "steel",
    "M13 4H27V10L33 16V33L20 37 7 33V16L13 10ZM20 15L12 23 20 31 28 23Z",
    "M14 9H26M10 17V26",
  ],
  Jewel: [
    "dusk",
    "M19 3L35 13 30 30 20 37 8 31 4 13ZM12 16L20 10 28 16 21 29Z",
    "M8 15L20 7 32 15M20 30V34",
  ],
};

function artwork(name: string): Art {
  if (art[name]) return art[name];
  if (name === "Stop Casting") return art.stopcasting;
  if (/potion|^Mighty Rage$/i.test(name)) {
    const [, flask, light] = art.Flask;
    const tint = /swiftness|invulnerability/i.test(name)
      ? "moss"
      : /free action/i.test(name)
        ? "tide"
        : /stoneshield/i.test(name)
          ? "steel"
          : /frenzy/i.test(name)
            ? "dusk"
            : /protection/i.test(name)
              ? "ember"
              : "blood";
    return [tint, flask, light];
  }
  if (/dynamite|grenade|sapper/i.test(name)) return art.Charge;
  if (/shout|howl/.test(name.toLowerCase())) return art["Demoralizing Shout"];
  if (/disarm|revenge|victory/i.test(name)) return art.Pummel;
  if (/clap|sweeping/i.test(name)) return art.Flurry;
  if (/spear|mocking|damage/i.test(name)) return art["Heroic Strike"];
  if (/tank|wall|block|last stand/i.test(name)) return art["Defensive Stance"];
  if (/resist/i.test(name)) return art["Sunder Armor"];
  if (/pvp/i.test(name)) return art["Battle Stance"];
  if (/skull/i.test(name)) return art["Death Wish"];
  return art.Jewel;
}

export const Picture = memo(function Picture({ name }: { name: string }) {
  const [theme, shape, detail] = artwork(name);
  const [light, mid, dark] = palette[theme];
  return (
    <svg
      aria-hidden="true"
      className="picture"
      viewBox="0 0 40 40"
      preserveAspectRatio="none"
      style={{
        background: `radial-gradient(ellipse at 65% 32%, ${light}, ${mid} 46%, ${dark} 95%)`,
      }}
    >
      <path d="M0 36L26 0H15L0 24ZM10 40L40 8V24Z" fill="#fff" opacity=".18" />
      <path
        d={shape}
        fill={light}
        fillRule="evenodd"
        stroke={dark}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d={detail} fill="none" stroke="#fffbe3" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
});
