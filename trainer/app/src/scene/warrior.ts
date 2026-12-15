import * as T from "three";
import type {
  Loadout,
  RigDefinition,
  SceneAssets,
  Socket,
  WarriorModule,
  WarriorSetup,
} from "../../../contracts/scene";
import { placeholderGrip } from "./standins";
import { itemProps } from "./warriorProps";

function skeletonOf(root: T.Group) {
  const bones = new Map<string, T.Bone>();
  let skeleton: T.Skeleton | undefined;
  root.traverse((node) => {
    if (node instanceof T.Bone) bones.set(node.name, node);
    if (node instanceof T.SkinnedMesh) skeleton ??= node.skeleton;
  });
  return { bones, skeleton };
}

function bindArmor(armor: T.Group, bones: Map<string, T.Bone>) {
  const joints: T.Bone[] = [];
  armor.traverse((node) => {
    if (node instanceof T.Bone) joints.push(node);
    if (node instanceof T.SkinnedMesh) {
      const skin = node.skeleton;
      const mapped = skin.bones.map((joint) => {
        const bone = bones.get(joint.name);
        if (!bone) throw new Error("Missing armor bone " + joint.name);
        return bone;
      });
      node.bind(new T.Skeleton(mapped, skin.boneInverses), node.bindMatrix);
    }
  });
  for (const joint of joints) {
    const parent = bones.get(joint.name);
    for (const child of [...joint.children]) {
      if (child instanceof T.Bone) continue;
      if (!parent) throw new Error("Missing attachment bone " + joint.name);
      parent.add(child);
    }
    joint.removeFromParent();
  }
}

async function loadBody(assets: SceneAssets) {
  const { manifest } = assets;
  const rig = assets.rig();
  if (manifest.warriorBody && manifest.warriorArmor && manifest.warriorClips) {
    const [body, armor, clips, definition, movement] = await Promise.all([
      assets.model("warriorBody"),
      assets.model("warriorArmor"),
      assets.model("warriorClips"),
      rig,
      manifest.warriorLocomotion ? assets.model("warriorLocomotion") : undefined,
    ]);
    if (body && armor && clips?.animations.length) {
      const { bones, skeleton } = skeletonOf(body.scene);
      try {
        if (!skeleton) throw new Error("Missing warrior skeleton");
        bindArmor(armor.scene, bones);
        body.scene.add(armor.scene);
        return {
          root: body.scene,
          clips: clips.animations.concat(movement?.animations ?? []),
          bones,
          skeleton,
          rig: definition,
          armor: armor.scene,
          standIn: !!manifest.warriorLocomotion && !movement?.animations.length,
        };
      } catch (error) {
        console.warn("Using legacy warrior", error);
      }
    }
  }
  const [legacy] = await Promise.all([assets.model("warrior"), rig]);
  const root = legacy?.scene ?? assets.standins().warrior;
  return { root, clips: legacy?.animations ?? [], ...skeletonOf(root), standIn: !legacy };
}

function attachSockets(root: T.Group, rig: RigDefinition, bones: Map<string, T.Bone>) {
  const sockets: WarriorModule["sockets"] = {};
  root.updateMatrixWorld(true);
  for (const name of Object.keys(rig.sockets) as Socket[]) {
    const { bone, position, forward, up } = rig.sockets[name];
    const parent = bones.get(bone);
    if (!parent) continue;
    const socket = new T.Group();
    socket.name = "socket_" + name;
    socket.position.fromArray(position);
    socket.up.fromArray(up);
    socket.lookAt(new T.Vector3().fromArray(forward).add(socket.position));
    root.add(socket);
    parent.attach(socket);
    sockets[name] = socket;
  }
  return sockets;
}

export async function warrior({ scene, assets, loadout }: WarriorSetup): Promise<WarriorModule> {
  const [body, weapons] = await Promise.all([loadBody(assets), assets.model("weapons")]);
  const { root, rig, bones, armor } = body;
  const { manifest } = assets;
  const names = manifest.warrior?.weaponBones;
  const sockets: WarriorModule["sockets"] = rig ? attachSockets(root, rig, bones) : {};
  sockets.hand_r ??= root.getObjectByName(names?.main ?? "hand_r");
  sockets.hand_l ??= root.getObjectByName(names?.off ?? "hand_l");
  root.rotation.y = Math.PI;
  scene.add(root);
  if (sockets.hand_r && weapons) itemProps(sockets.hand_r, weapons.scene);

  const attached: T.Object3D[] = [];
  let standIn = false;
  let equipped: Loadout | undefined;
  function equip(next: Loadout) {
    const { gear, twoHand, shield } = next;
    if (equipped?.gear === gear && equipped.twoHand === twoHand && equipped.shield === shield)
      return;
    equipped = next;
    standIn = body.standIn || !weapons;
    const worn = new Map(gear.map(({ slot, id }) => [slot, id]));
    if (armor) {
      const hidden = new Set<string>();
      for (const [slot, piece] of Object.entries(manifest.warriorArmor?.slots ?? {})) {
        const mesh = root.getObjectByName(piece.mesh);
        if (!mesh) continue;
        mesh.visible = worn.has(slot);
        if (mesh.visible) for (const region of piece.hides ?? []) hidden.add(region);
      }
      for (const [region, meshes] of Object.entries(manifest.warriorBody?.regions ?? {})) {
        for (const name of [meshes].flat()) {
          const mesh = root.getObjectByName(name);
          if (mesh) mesh.visible = !hidden.has(region);
        }
      }
    }

    for (const item of attached.splice(0)) item.removeFromParent();
    function mount(socket: Socket, slot: string, fallback: string) {
      const id = worn.get(slot);
      if (gear.length && !id) return;
      const name = slot === "offHand" && shield ? "shield" : manifest.weapons?.models?.[id ?? slot] ?? fallback;
      const parent = sockets[socket];
      const item = weapons?.scene.getObjectByName(name);
      if (socket === "back" && (!item || !parent)) return;
      if (!parent || !item) standIn = true;
      if (!parent) return;
      const copy = item?.clone() ?? new T.Group();
      if (!item) placeholderGrip(copy);
      copy.userData.equippedSlot = slot;
      parent.add(copy);
      attached.push(copy);
    }
    mount("hand_r", "mainHand", twoHand ? "mace_2h" : "mace");
    if (!twoHand) mount("hand_l", "offHand", shield ? "shield" : "axe");
    if (worn.has("ranged")) mount("back", "ranged", "ranged");
  }
  equip(loadout);
  return {
    ...body,
    sockets,
    equip,
    get standIn() {
      return standIn;
    },
    update() {},
  };
}
