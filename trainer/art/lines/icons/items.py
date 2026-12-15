from paint import *
from combat import flames

def object_light(name,bg,shine,x,y,scale,angle=0,gain=1.14,tint=None):
    ground(bg,46,50)
    glow(44,48,34,shine,.5)
    model(name,x,y,scale,angle,gain,tint)

def bottle(name,file,x,y,s,angle,light,bg,flash,trail=None):
    ground(bg,41,48,52)
    glow(44,51,32,light,.59)
    if trail: trail()
    fx,fy=flash
    glow(fx,fy,18,light,.36)
    dots(43,35,30,24,13,light,.94)
    model(file,x,y,s,angle,.98 if file=='invulnerable' else 1.14)
    save(name)

bottle('Swiftness Potion','speed',42,48,95,29,'0b608e','031734',(21,53),lambda:rays(64,31,163,'3766a4',11))
bottle('Free Action Potion','free',46,46,83,-6,'ffb212','501520',(38,55))
bottle('Greater Stoneshield Potion','stoneguard',44,45,81,-15,'8de2ff','064550',(22,46))
bottle('Major Frenzy Potion','frenzy',44,47,91,-34,'eb48f4','391358',(45,50))
bottle('Limited Invulnerability Potion','invulnerable',46,43,83,3,'88e2ff','122d67',(25,57))
bottle('Greater Fire Protection Potion','fireguard',41,48,86,39,'35f7ba','8c220a',(25,52),lambda:flames(55,74,4,68,60))
bottle('Great Rage Potion','rage',45,41,110,-40,'ff6b11','651600',(56,45),lambda:sparks(59,46,32,'ff9e21',50))
bottle('Major Healing Potion','heal',44,43,(101,91),-25,'ff4356','072139',(23,51),lambda:dots(51,40,31,30,24,'354279',2))

ground('551123',41,42)
glow(45,45,34,'ff5419',.77)
sparks(21,16,22,'ffa632')
model('bundle',48,44,84,15,1.1)
flare(33,7,15,'ffae29')
save('SAF-T Clever Dynamite')

ground('101723',43,47,36)
glow(48,52,26,'039448',.45)
model('sapper',42,50,94,12,1.19,flip=True)
flare(23,14,20,'ff7a00')
glow(23,14,10,'ff3006',1.05)
save('Goblin Sapper Charge')

ground('06275d',41,54)
glow(49,49,43,'2487fa',.97)
sparks(23,20,20,'7efeff',32)
model('orb',49,42,83,12,1.25,flip=True)
flare(24,13,14,'77ffff')
save('Thorium Grenade')

object_light('buckle','071844','074197',45,116,(260,218),-6,1.14)
save('Gadget')

ground('061e4d',48,45)
glow(50,46,28,'136bc5',.61)
plate([(8,36),(11,-6,52,-14,68,32),(54,31),(43,16,22,15,8,36)],'a9172d ff7639 ffcb4f c62130',24,1.6)
ink([(18,46),(66,31),(80,49),(77,76),(36,73)],'030617')
model('helm',45,47,(81,96),-6,1.12,'081526 474465 d97119 ffcc5b ffffe3')
save('Helm')

ground('60072f',40,46)
model('invulnerable',31,42,66,-24,1.11)
for j in range(3):
    x=51+j*9
    arc([(x,32-j*11),(x+14+j*5,44,x,56+j*11)],'fe1943',4.1)
flare(42,48,10,'ff9094')
save('LipTaunt')

object_light('cross','461827','9c293d',47,43,73,-3,1.23)
save('Cross')

object_light('skull','280929','861482',45,39,(80,76),4,1.18)
save('Skull')

object_light('horseshoe','091328','164576',48,46,81,-17,1.07)
save('Mount 38')

object_light('scope','0a4a53','199e82',48,44,88,-9)
flare(22,48,12,'99cbff')
save('FindMob')

ground('0a1246',44,43,43)
for x in (23,40,56,71):
    glow(x,48,rng.uniform(13,22),'353e8d',.32)
model('maul',44,60,(124,107),47,1.05,'111125 655889 c4cdef fffddd fffff7')
save('SetDamage')

ground('180b29',47,46)
glow(48,42,37,'770f62',.6)
mask=model('shield',45,43,(80,76),-15,1.1)
edge=1-np.minimum.reduce([np.roll(mask,k,(0,1)) for k in ((4,0),(-4,0),(0,4),(0,-4))])
blend(mask*edge,palette(Y/90,'fffbd3 db9e3a ffe4a4 874214'))
save('SetTank')

ground('061f29',47,46)
glow(49,43,35,'06c68e',.71)
model('gorget',46,32,(99,128),-6,1.15)
flare(47,51,10,'b1ffeb')
save('SetResist')

object_light('back','140c1d','641132',43,54,(122,92),-9,1.07,'100626 631237 b9183a ff4742 ffc18a')
ball(37,31,9,9,'ffb43b',gloss=.68,reflection='fff3ad')
save('SetPvP')

object_light('plantains','431b07','c66914',49,49,94,-23,1.03)
for x,y in [(39,21),(57,19)]:
    line([(x,y+7),(x-5,y,x+3,y-4,x-1,y-10)],'fffbd5',1.9,.62)
save('Deep Fried Plantains')

object_light('hearth','190b28','5b21b0',46,50,85,-2,1.17)
save('Hearthstone')

object_light('trinket2','180e46','394fa3',43,28,(126,110),-21,1.13,'071635 185681 2cd0db ffe8a1 fffffc')
flare(47,46,8,'b7f6ff')
save('Diamond Flask')

object_light('trinket1','0e0a37','157388',46,18,149,5,1.19)
flare(44,50,9)
save('Greater Insignia of the Horde')

object_light('heart','2f0d63','107ce0',46,43,90,-8,1.09)
glow(40,47,18,'0bf5d4',.48)
flare(34,40,8,'b0fffc')
save('Major Healthstone')

object_light('wrap','211b59','5550cd',48,47,93,-15,1.02)
save('Heavy Runecloth Bandage')

object_light('crystal','291450','4855c2',46,47,90,-9,1.09)
flare(49,16,10,'c3f4ff')
flare(27,40,7,'f6bdff')
save('Find Minerals')

ground('0e1723',40,50)
glow(45,43,32,'184584',.68)
rays(74,26,149,'b57432',9)
model('bow',49,55,(132,92),157,1.09,tint='270e17 d27728 ffdb92 fff4d1 fffff8')
save('Shoot Crossbow')
