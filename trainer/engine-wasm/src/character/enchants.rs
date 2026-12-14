use forever::data::{Enchant, HandType, Item, ItemSlot, WeaponType};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

#[derive(serde::Deserialize)]
struct Enchants {
    scopes: BTreeSet<u32>,
    effects: BTreeMap<u32, String>,
}

fn data() -> &'static Enchants {
    static DATA: OnceLock<Enchants> = OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!("enchants.json")).expect("invalid enchant data")
    })
}

pub fn effect(id: u32) -> &'static str {
    data().effects.get(&id).expect("missing enchant effect")
}

pub fn kind(enchant: &Enchant) -> &str {
    match enchant.effect_id {
        2603 => "fishingPole",
        7943 => "twoHand",
        _ => &enchant.enchant_type,
    }
}

pub fn types(item: &Item) -> &'static [&'static str] {
    if item.slot == ItemSlot::Ranged && !data().scopes.contains(&item.id) {
        return &[];
    }
    match &item.weapon {
        Some(w) if w.kind == WeaponType::Staff => &["normal", "twoHand", "staff"],
        Some(w) if w.hand == HandType::Two => &["normal", "twoHand"],
        _ => &["normal"],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use forever::data::db;

    #[test]
    fn effects_and_item_families_match_database() {
        let db = db();
        for enchant in &db.enchants {
            assert!(!effect(enchant.effect_id).is_empty());
        }
        assert_eq!(types(&db.items[&19103]), ["normal"]);
        assert_eq!(types(&db.items[&647]), ["normal", "twoHand"]);
        assert_eq!(types(&db.items[&19107]), ["normal"]);
        assert!(types(&db.items[&13173]).is_empty());
        assert_eq!(effect(2618), "Agility +9");
        assert_eq!(effect(7645), "All Stats +4");
        assert_eq!(kind(db.enchant(7943, ItemSlot::Weapon).unwrap()), "twoHand");
        assert_eq!(kind(db.enchant(2603, ItemSlot::Weapon).unwrap()), "fishingPole");
    }
}
