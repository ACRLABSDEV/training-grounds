import type { Profile } from "../../../contracts/profile";

async function read(name: string): Promise<Profile> {
  const response = await fetch("./profile/" + name);
  if (!response.ok) throw Error(response.statusText);
  const profile = await response.json();
  if (profile.schema !== 1) throw Error("Unsupported profile schema");
  return profile;
}

export async function loadProfile() {
  try {
    return { profile: await read("profile.json"), sample: false };
  } catch {
    return { profile: await read("profile.sample.json"), sample: true };
  }
}
