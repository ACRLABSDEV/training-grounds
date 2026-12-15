from paint import *
from items import object_light
from combat import flames

ground('3a7984',43,44,62)
glow(50,37,42,'88efff',.52)
model('vanguard',50,55,124,1,1.16)
save('Warrior portrait')

ground('711708',50,41,63)
glow(41,44,48,'ff520a',.51)
model('target',50,65,119,0,1.14)
glow(41,45,6,'ff8124',.76)
glow(58,45,6,'ff8124',.8)
save('Target portrait')

ground('543109',43,51)
rays(49,80,-90,'ffd453',11)
model('head',50,53,101,0,1.13)
for x in (24,49,74):
    flare(x,15 if x==49 else 26,11,'ffcd61')
save('buffs.kings')

ground('641711',45,48)
glow(44,43,34,'fa5728',.66)
model('shoulder',54,54,96,5,1.24)
arc([(5,72),(43,69,69,18)],'ff8739',6)
save('buffs.might')

ground('174a1c',51,49)
glow(51,48,42,'5deb0f',.65)
for x,y,h,a in [(64,40,34,30),(37,36,36,-37),(55,61,31,61)]:
    ball(x,y,14,h,'68b00d',a,.4,'ddfe89')
    u,v=sin(radians(a)),cos(radians(a))
    line([(x+u*h,y-v*h),(x-u*h,y+v*h)],'e9e068',3)
flare(47,63,13,'dbff87')
save('buffs.markOfTheWild')

ground('382569',50,52)
glow(43,38,44,'9b50e1',.62)
model('chest',53,54,95,-8,1.19)
arc([(12,41),(31,74,49,81),(84,73,93,37)],'bf81ff',6)
flare(50,39,17,'ffcaf4')
save('buffs.fortitude')

object_light('totem','622511','ff8213',48,53,100,0,1.19,'1a0b0d 963919 d37612 ffe584 fffbcf')
rays(54,30,-95,'ffd129',9)
flare(48,24,10)
save('buffs.strengthOfEarth')

object_light('totem','220f44','b368ee',42,51,83,21,1.08,'100829 56358d ad7af6 f6c8ff fff2ea')
arc([(19,73),(83,68,87,18)],'ce7cff',6)
flare(51,28,13,'e4c3ff')
save('buffs.graceOfAir')

object_light('totem','07495e','0fd7e6',50,51,93,-6)
arc([(55,38),(-16,54,16,79,91,38)],'55ffc1',6)
arc([(66,56),(20,64,9,35)],'66d5ff',3)
save('buffs.windfury')

ground('673012',52,43)
glow(44,45,42,'ff8b11',.73)
model('call',44,54,96,-11,1.13)
for i in [-1,1]:
    plate([(50+i*37,45),(50+i*43,18),(50+i*11,29)],gold,23)
flare(29,33,8)
save('buffs.leaderOfThePack')

object_light('chest','6f3715','ff961c',49,55,110,-7,1.1)
arc([(19,17),(62,36,68,88)],'ffd674',7)
arc([(81,24),(38,46,28,86)],'ff760c',5)
flare(50,45,10)
save('debuffs.exposeArmor')

ground('350561',42,52)
glow(47,43,36,'b400ff',.7)
for side in [1,-1]:
    for x,y,r,a in [(26,36,32,42),(22,66,21,131)]:
        ball(49+x*side,y,13,r,'b343ff',a*side,reflection='ff7aff')
charge(49,51,15,'f455ff')
save('debuffs.faerieFire')

object_light('skull','770024','fb124b',50,47,90,6,1.07,'150309 6f0b2e d83541 ffb07b ffd3be')
arc([(2,69),(49,91,99,48)],'ff261f',5)
save('debuffs.curseOfRecklessness')

object_light('trinket1','144a26','a6ff2c',52,46,114,-17,1.06,'071711 26532b 5bb040 b5e345 faff94')
charge(56,48,9,'aafe30')
save('debuffs.giftOfArthas')

for sign,file,name,tint in [(-1,'red_stone','main','ff8122'),(1,'blue_stone','off','428eff')]:
    object_light(file,'27345a',tint,49,56,91,sign*25)
    flare(49+sign*16,24,17,tint)
    sparks(49+sign*16,24,16,tint)
    save('consumables.'+name+'HandStone')

for file,name,c,a in [('rage','Strength elixir','ff4430',31),('fireguard','Agility elixir','2ef072',-28),
                       ('free','Attack power elixir','ff9e1b',4),('frenzy','Zanza','d05aff',32),
                       ('swift','Flask','1acfff',-11)]:
    object_light(file,'312747',c,51,41,110,a)
    flare(51-23*sin(radians(a)),64,10,c)
    save(name)

object_light('dumplings','532820','ff9315',50,53,97,-9,1.02)
save('Food')

ground('66041a',55,51)
model('chest',48,56,129,-18,1.18)
for x,y,r in [(24,48,9),(46,38,17),(75,30,7)]:
    arc([(x-5,y-24),(x-4,y+14,x+6,y+33)],'fc0e44',6)
    ball(x+6,y+33,r,r,'e50335',reflection='ff763d')
save('Deep Wounds')

ground('06374d',50,51)
glow(61,41,32,'4fe9ff',.71)
model('sword',44,54,117,78,1.17)
arc([(12,65),(49,56,99,23)],'98efff',6)
save('Spearing Strike')

ground('641212',48,39)
flames(55,66,5,56,58)
model('hand',44,78,113,156,1.2)
glow(38,46,35,'ff1216',.66)
save('Blood Fury')

object_light('moon','14195b','434bed',43,53,99,-21)
flare(56,32,15,'7cd2ff')
save('Darkmoon Card: Maelstrom')

object_light('boomerang','4d2918','d36116',50,47,98,-30)
flare(31,26,11)
save("Linken's Boomerang")

object_light('hand','59260e','ff8413',45,50,99,-37,1.3)
flare(33,35,11)
save("Blackhand's Breadth")

object_light('heart','770e21','ff1c11',50,51,92,24,1.16,'2a0b15 7a1527 dd1721 f29626 fff5ad')
flare(57,32,14,'ffc182')
save('Heart of Wyrmthalak')

object_light('root','312345','e89139',50,55,111,-27)
save('Whipper Root Tuber')

ground('132b70',42,47)
model('moon',49,47,101,33,1.21)
flare(55,31,34,'9ab9ff')
save("Elune's Light")

object_light('crystal','161942','8f62f8',45,60,130,10,1.1,'19092b 5b2cc9 c1a6eb fde7fc fffeff')
flare(40,26,11,'ffccff')
save('Jewel')

ground('804a08',45,53)
rays(59,87,-103,'ffd245',20)
glow(49,48,42,'ff990a',.82)
model('hand',54,58,117,153,1.28)
arc([(18,10),(23,55,80,83)],'ffcf4a',6)
for x,y in [(16,51),(46,27),(74,34)]:
    charge(x,y,6,'0fff98')
flare(45,27,12,'c2ffad')
save('Holy Strength')

ground('6a163d',45,61)
glow(50,47,38,'e92016',.64)
model('rage',48,39,112,19,1.11)
arc([(61,31),(93,69,18,89)],'ff8512',6)
save('Mighty Rage')
