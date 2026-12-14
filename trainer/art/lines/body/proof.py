from boards import Sheet, amber, jade, faint, mono, white, panel, rule, trim
import subprocess
import json


def sheets(here):
    f = here / "pass3"
    s = Sheet(
        2090,
        1360,
        "REEF    /    BODY     +     SILHOUETTE",
        "The reef runner",
        "Bind pose    /    Orthographic views at one scale    /    2.42 m to crown, 2.52 m including hair",
    )
    for x, tag, key in [(54, "01    FRONT", "front"), (820, "02    PROFILE", "side"), (1334, "03    REAR", "back")]:
        s.text(x, 254, tag, 24, jade, mono)
        s.image(f / (key + ".png"), x, 278)
    for x in [784, 1300]:
        s.box(x, 228, x + 1, 1274, rule)
    s.text(
        54,
        1311,
        "Three fingers and opposing thumb     /     Three independently weighted toes     /     Four braid controls",
        25,
        faint,
    )
    s.save(here / "turnaround.png")
    s = Sheet(
        1856,
        1658,
        "REEF    /    BODY     +     DETAILS",
        "Face, hands and feet",
        "Amber eyes    /    Broken right tusk    /    Four-link copper braid    /    Horn nails",
    )
    for x, label, name in [(42, "01    THREE QUARTERS", "portrait"), (952, "02    FIGHTING GUARD", "guard")]:
        s.text(x, 253, label, 24, jade, mono)
        s.box(x, 278, x + 855, 1038, panel)
        s.image(f / (name + ".png"), x + (31 if name == "portrait" else 76), 279, "-resize", "855x760")
    for x, label, name in [
        (42, "03    OPEN", "palm"),
        (496, "04    GRIP STUDY", "fit"),
        (950, "05    END VIEW", "bore"),
        (1404, "06    TOES", "sole"),
    ]:
        s.text(x, 1109, label, 23, amber, mono)
        s.box(x, 1134, x + 419, 1569, panel)
        s.image(f / (name + ".png"), x, 1134, "-resize", "420x436")
    s.text(
        42,
        1618,
        "Grip study uses a fitted 62 mm cylinder. The movement sheet shows the frozen socket and the original stress pose.",
        23,
        faint,
    )
    s.save(here / "details.png")


def compare(here):
    root = here.parents[2]
    f = here / "pass3"
    live = root / "gauntlet/bar/screens/live_out_of_combat.jpg"
    product = here / "product"
    product.mkdir(exist_ok=True)
    for key in ("product", "skin"):
        source = root / ".eyes/results" / ("body-r3-" + ("nogear" if key == "skin" else key))
        if (source / "drive.out").exists():
            for view in ["setup", "warrior_close", "warrior_front", "warrior_back", "play"]:
                if not (source / (view + ".png")).exists():
                    continue
                subprocess.run(
                    [
                        "magick",
                        str(source / (view + ".png")),
                        "-strip",
                        "-quality",
                        "94",
                        str(product / (key + "-" + view + ".jpg")),
                    ],
                    check=True,
                )
            (product / (key + ".jsonl")).write_bytes((source / "drive.out").read_bytes())
    s = Sheet(
        2044,
        1510,
        "REEF    /    BODY     +     PLAY CAMERA",
        "The view from behind",
        "1728 × 1117 window    /    Equal 152 × 144 crops    /    Original pixels above and threefold enlargement below",
    )
    views = [
        ("LIVE   /   ARMS", live, 864, 576),
        ("01   /   BLOCKOUT", here / "pass1/play.png", 864, 558),
        ("02   /   SCULPT", here / "pass2/play.png", 864, 558),
        ("03   /   SKIN", f / "play.png", 864, 558),
    ]
    for j, (title, path, x0, y0) in enumerate(views):
        x = 48 + 491 * j
        s.text(x, 250, title, 25, jade if j else amber, mono)
        ops = [
            "-resize",
            "1728x1117",
            "-crop",
            f"152x144+{x0 - 76}+{y0 - 72}",
            "+repage",
            "-background",
            "#623626",
            "-alpha",
            "remove",
        ]
        s.box(x, 275, x + 456, 433, panel)
        s.image(path, x + 152, 282, *ops)
        s.image(path, x, 452, *ops, "-sample", "300%")
    bounds = {str(i): trim(here / f"pass{i}" / "play.png") for i in (1, 2, 3)}
    (f / "bounds.json").write_text(json.dumps(bounds, indent=2) + "\n")
    s.text(48, 956, "04   /   EQUIPPED IN CHROME", 25, amber, mono)
    path = root / ".eyes/results/body-r3-product/play.png"
    if path.exists():
        ops = ["-crop", "152x144+789+497", "+repage"]
        s.image(path, 48, 984, *ops, "-sample", "300%")
        s.image(path, 532, 984, *ops)
        s.text(534, 1181, "CHROME    /    IDLE  0.25 s", 22, jade, mono)
        s.text(534, 1239, "Equipment covers the hands and calves.", 25, white)
        s.text(534, 1280, "The arm remains visible against the chest.", 25, white)
        s.text(534, 1321, "The braid overlaps the back gear.", 25, white)
        width, height = map(int, bounds["3"].split("+")[0].split("x"))
        s.text(534, 1419, f"Body alone    /    {width} × {height} px    /    {height / 1117:.2%}", 21, faint, mono)
        s.image(
            root / ".eyes/results/body-r3-product/warrior_back.png",
            1116,
            983,
            "-crop",
            "1000x560+364+15",
            "+repage",
            "-resize",
            "871x488",
        )
    s.save(here / "comparison.png")
    isolated = root / ".eyes/results/body-r3-nogear"
    fitted = root / ".eyes/results/body-r3-product"
    if not all((d / "play.png").exists() for d in (isolated, fitted)):
        return
    board = Sheet(
        1980,
        1780,
        "REEF    /    BODY     +     CHROME",
        "From play distance to portrait",
        "1728 × 1117 windows    /    Original pixels, then fourfold enlargement    /    Trainer held at 0.25 s of combat idle",
    )
    for i, (label, source, cx, cy) in enumerate(
        [
            ("LIVE   /   ARMS", live, 864, 576),
            ("TRAINER   /   ARMOR HIDDEN", isolated / "play.png", 865, 569),
            ("TRAINER   /   EQUIPPED", fitted / "play.png", 865, 569),
        ]
    ):
        x = 48 + 638 * i
        board.text(x, 253, label, 24, amber if not i else jade, mono)
        board.box(x, 281, x + 608, 441, panel)
        crops = ["-resize", "1728x1117", "-crop", f"152x144+{cx - 76}+{cy - 72}", "+repage"]
        board.image(source, x + 228, 289, *crops)
        board.image(source, x, 463, *crops, "-sample", "400%")
    for i, (label, source) in enumerate(
        [("BODY   /   PRODUCT LIGHTING", isolated), ("BODY   /   ARMOR AND WEAPONS", fitted)]
    ):
        x = 48 + 961 * i
        board.text(x, 1105, label, 24, jade, mono)
        board.image(
            source / "warrior_close.png", x, 1132, "-crop", "1360x870+180+59", "+repage", "-resize", "923x591"
        )
    board.save(here / "chrome.png")
