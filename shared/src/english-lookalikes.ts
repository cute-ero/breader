/*
 * English words, and names from elsewhere, whose letters read as Chinese syllables too: "manage" is
 * "ma na ge", "China" is "chi na". Never said as Chinese (chinese-names.ts). Taken from an English
 * dictionary by how often each is used, and looked over by hand.
 */

const WORDS = `
aba ababa abaca abadi abate abating abaxile abi abide abiding abie abilene abitibi abo abode abu abuse aca acadian
acai acari ace acetate acha ache aci acu acumen acuminate acute ada adage adama adamantine adamawa adan adana adani
ade adela adelaide adele adelia adelina adeline adenine adi adina adipose aditi adu afa afore aga agalaxia agama agata
agate age agen agence agenda agouti agu agua aha ahaha ahahaha ahu aida aidan aide aiding aiken ailing aiming ainu
aire airedale aisha aka akai akali akan akane akashi ake aku akuma ala alaba alabama alamo alan alana alani alanine
alanna ale alehouse alena alene alexi alexia alexian alexie alexin ali alia alibaba alibi alicante alice alida
alienate alienating alike alin alina aline aling alisa alisha along alongside alu alumina alun ama amadou amala amalia
aman amanda amani amanita amari amati amaya amaze amen amending ami amide amie amiga amin amina amine amini aminu
amiri amirite amita amixia amo amore amu amuse ana anan anana ananda anansi ananta anasazi anda andaman andante ande
andesite andi andie ane anemone ange angela angelica angelika angelina angeline angelique angelou anglaise angle
anglia anglian anglican angling ani anika aniline anima animate animating anise anita anka anna annalise annan
annandale anne annexin annexing annexure anni annie annika anning ansa ansari ansi anta ante anti antiboxing
anticipate anticipating antifa antigen antimixing antique anu anxietude anzhela aoyama apa apace apache apatite apennine api
apiece aping apo apu aqi aqu aran are areca aren arena arete ari arima arise arisen ariza arouse aru aruba arugula
arun aruna arusha asa asada asami asana asante ase asha ashanti ashe ashen asi aside asinine asu asuka asuna ata
atacama atalanta atari ataxia ataxite ate ati ating awa awaiting awake awaken awakening awami awan aware awoke awoken
axi axia axiata axiate axie axile axine axing axinite axite axumite axunge aya ayala aye ayesha ayu aza azarenka azeri azha
azide azure azurite azusa babi babu baca bachata bache bada badan bade badu baga bagan baha bahai bahama bahamian
bahasa bailie bailing baiting baize baka bake bakehouse bakelite baku bakula bala balai balaji balalaika balan balance
balanchine bale bali balinese baling balu baluchi bama bana banana banca banda bandage bandana bandanna bande bandi
banding bane banga bangla bangladeshi bangle bangui bani banning banque banqueting banting bantu banya banyan banzai
bapu baqi bare bari barite baru base baseline baseman basilica basu bata bate bateman bating batu baxi baya bayan
baying bayou baze beige benda bending bengali benghazi benji bennie benning benteke benzema benzene bianca bianchi
biangulate bibi bice bide biding bihari bike bile bilirubin bimini binance binding bine bingbing binge bingle bini
binning bite biti biting bitumen biwa bixin boba boban bobo boca boche bode bodega bodice bodie bodine bofa boga bogan
bohemian boke boku bola bolan bole bolin boling boma bona bonanza bone boni boniface boning bonita boquete bore boren
bosa bose boseman bosun bota botanique bote bowen boxing bozeman bubo buchanan buda bufo buhari bulacan bumi buna bure
buri burundi bushi busi butadiene butane bute buyin buying caba cabana cabin cabinda cabo caca cacao cache cachexia
cacique cade cadi cagayan cage caiman caine caique cajun cake cala calamari calamine cale cali caliban caligula
calipari calve cami camila camo camomile cana canada canadian canandaigua cancan canceling cancun candace candela
candi candice candida candidate candidature cane canine caning canna cannibalize canning cannula cantabile cantata
cantina canting cantu capa capacitance capita capitalise capitalize capitan capitulate capitulating capo capone capote
care cari caricature carina casa case casemate catalan catalase catalina catalunya catamaran catan catarina cate
catena caterina caxiri cayuga caza cebu cece cecelia ceci cecile cecilia cede ceding celia celibate celina celine
cementing cena cengage censure cepa cere ceri cerise cesare ceta ceti chace chadian chaining chaise chaka chalice
chama chamomile chance chanda chandi chandu chane change changeling channeling channing chanting chapin chaque chase
chatelaine chaya chechen cheka chela chelate chelating chemie chemise chemo cheque cheri cheshire chiba chica chicane
chicha chichi chide chiding chihuahua chika chile chili chiming china chinaman chine chinese chiricahua chiseling
chita chula chute cibola cicada cilia ciliate cima cine cinema cite citi citing citizen congregate congregating
couponing couture couxia cuba cuban cuda cudi cuisine cumin cuming cuna cunha cunning cuomo cupola cure curitiba cuse
cute cutie dabo daca dace dada dade dadu daisuke dalai dale dali dalia dama damage daman damen damian damone dana
danai dance danda dandenong dane dangle dangling dani danica daniela daniele danni dannie dante danubian dare daren
dari dasha data database date dateline dating dawa daya dayan daze debase debate debating deben debenture debi debian
debilitating debutante debuting deca decade decanting decapitate decapitating decaying decide deciding decile decima
decimate decimating dede dedicate dedicating deduce deface defaming defence defenceman defending defense defenseman
defensemen defo defuse dehumanize deke dela delaine delaware delaying dele delegate delegating delete deleting deli
delia delicate delimiting delong deluca delude deluding deluge delve demanding demi deming demipique demise demo
demonize demote demoting demure dena denali denature dene denise denizen depending depo depose depositing depute dere
deride deriding desai desensitize desi desire desu detailing detaining dewan dexia dianna dianne dice didache diene
dieting dietitian dike dilate dilating dili diligence dilute diluting dima dinamo dine dingdong dingle dining dipole
dire disa disabuse disengage disentangle disentangling disuse dita diwali dixie dongle douce douche doula douse
dubuque ducati duce duchene duchenne duda dude dugong duke duma duncan dunce dune dungan dunlin dunmore dunne dunning
duomo dupage duping duque durance durante dure eba eben ebola eca ece echuca eci ecu eda edema edi edie edina editing
edu educate educating egan eine einen eire eisen ekaterina eke ela elaine elan elance ele elegance elena eli elia
elian eliciting elide elie elihu eliminate eliminating elin elina elisa elise elisha elite eliza elucidate elucidating
elude eluding eluting ema emailing eman emanate emanating emancipate emi emile emilia emilie emin eminence emo emoji
emote emoting emu emulate emulating ena encase enchanting enchilada enda ende ending endurance endure ene enema engage
engle enhance eni enrique enroute ensure entailing entangle entangling entice entire enugu env envying epa epi epicure
epipen epo epoque epoxide equ ere eren eri erica erika erling erma ermine erne ernie erudite esa ese esi esu eta etude
ewa ewan ewen exi exide exige exigence exigua exile exilian exiling exinanite exisiting exite exiting exudate exude
exuding exululate exuma exundance exundate eye eyepiece eying eze fabian facade face facile facilitate facilitating
fade fading fagan fage fake falun fama familia familiarize famine fana fanbase fane fanfare fanning fansite fantasize
fanti fanzine fare farina faruqi fata fatale fate fatima faxing faye faze feige fence fendi fending foci folate folia
foliage foliate folie fomenting fomo fore foreboding foreman fouling foxing fugu fuji fujimori fukuda fukuoka
fukushima fulani fumigate fuming furan fuse fuselage futile future fuze gaba gabi gade gage gaining gala galaxian
galaxie gale galena gali galina gama gaming ganapati ganda gane ganesha ganga gangbang ganglia gangrene gaping gare
garuda gata gate gatehouse gating gaza gaze gazebo gazi gehenna geisha gelatine gemini gena gene genie genitalia genji
genre gente gentian gentile genting gere geri geta geting gouda gouge guacamole guanine guantanamo guaque guatemala
guatemalan gude guha guidance guide guideline guiding guile guise gula gumi guna gunge gunman gunmen gunning guru
guwahati guyanese habana haben hachiman hada hade hadi hagan hagen hahaha haida haifa haiku haile hailing hainan haire
haiti haji haka hakan hake haku hakuna hala hale hali halide halve hama hamada haman hami hana hanan hance handa
handing haneda hange hangman hani hanna hannigan hanning hansa hanse hansen hanuman haole haque hare hari hariri haru
haruka harun hasan hasegawa hasina hate hati hating hawa haya hayao hayashi haye haze hazen hecate hegelian hehe heidi
heine heineken heinie hela hele helena helene heli helvetica hema hematite hemi hence henhouse henna hennebique
hennepin henning henri henrique hentai hepatica here heritage hesitance hesitate hesitating hexine hexing heya houdini
houlihan house houseman housemate huda huge hula hulu huma human humana humane humanize humanlike humayun humiliate
humiliating hunting hutu jicaque jihadi jima jimi jingle jingling jinping jinxing jiri juba judaica jude judicature
juga juha juju juke jule juli julia julian juliana juliane julianna julianne julie juma june juni junta jure juri jute
kabaka kabila kade kaduna kaga kagan kagawa kage kaha kahu kahuna kaiju kaine kaji kaka kakao kakapo kakashi kala
kalahari kale kali kalimantan kaling kalinga kama kamala kaman kamen kami kamikaze kamiya kana kanagawa kanaka kanan
kanata kanazawa kanda kane kanga kanji kannada kansan kante kantian kanu kaolin kaolinite kaori kaoru kapa karan
karaoke kare karelian karen karenina kari karina karine kasa kasha kashi kashima kasi kasumi kata katakana katana
katanga katarina kate katerina kati katie katipunan kawai kaya kaye kazan kaze kazi kazuma kazuo keke kele kemi kenai
kenan kenichi kenji kenmore kenna kennan kenta kenya kenyan keren keri kesha ketamine ketu keying kuala kuba kubo
kubota kudu kuku kukui kula kuli kuma kumari kumasi kunai kundalini kuni kuri kusa laban labile labo lacan lace lacuna
lada lade lading lagan lage laguna laila laine laique lake lakeside lalique lama lamenting lamin lamina laminate laminating
laming lana lanai lancashire lance landa landing lane langdale lange language lani laning lanka lanning lantana laputa
lari larixin lata late lateran laterite latina latitude laxifoliate laxing layin laying lazare laze lazuli lebanese leben
leche leda lede legalese legalise legalize legate legenda leica leila leisure lela lele lelia leman lemonade lena lene
leni lenin lepage lete lexi lexia lexie lexing liana lice licence license licensure lichen lida liege liga ligature like
liken likening lila lile lili lilian liliana lima liman liming limiting limo limonene limousine lina linda linde line
linehan lineman linemen linen linga linge lingua lining linkage linke lipa lipase lipo lipoma lire lisa lise lita lite
litigate litigating liza longmire louse luanda luba luca lucan luce lucha luci lucida lucile lucina lucite luge luka
lukaku luke lula lulu luma lumen lumiere lumina luminaire luminance luna lune lunge lupine lupita luque lure lusaka
lute luxulianite macaca macan macao macaque macarena mace machan mache machen machete machi machida machina machine
machinegun machining machu macula mada madan made madeleine madeline madi madiba madigan maga magazine mage magenta
maguire maha mahama mahan mahayana maida maidan maiduguri mailing maiming maine maire maize makati make maku mala
malachi malachite malaga malaise malala malang malate malaya malayan male malema mali malia malian malibu malice malin
malina maling mama mamadou maman mami mamie mamo mana manage managua manama mance manche manchu mancini mancunian
manda mandala mandan mandate mandating mande mandela mandi mane manga mangala manganese mange mangle mangling mani
manicure manila manipulate manipulating manitou maniu manmade manmohan manna mannan mannie manning manque manrique
manse manta manu manuka manure manzanita maori mapo mapuche mare maren mari marika marina marinade marinate marinating
marine mariposa marisa maru maruti masa masai masala masao mase masha mata matai matata mate mati mating mature maxi
maxie maxima maximate maximian maximilian maximin maximise maximite maximize maximo maxine maxing maya mayan maye maza
maze mazhabi meiji meine mende mendelian mending mengele mensa mica mice miche michele michelin michi michigan midi
mika mikasa mike miku mila milan milanese milani mile milena mili militarize mima mimi miming mimo mimosa mina minami
mince mindanao minding mine minge mingle mingling mini minima minimise minimize mining minke minna minnehaha minnie
mintage minting minute minuteman minutemen minyan miranda mire miri misa mise miserere misha mishima misuse mita
mitanni mite mitigate mitigating mixi mixin mixing mixite miya miyu moba mobi mobile mobilise mobilize mobo moca mocha
mochi moda mode modeling modena modi modulate modulating module mofo moga mogadishu mohan mohegan moke mola mole
molecule molina molinari moline moma momenta momo mona monahan monaxile monazite mone monetize moni monica monika
monique moping moran more morehouse morena mori morita mose moshe moshi mota mote moti motile motu moule moulin mouse
moxie moya mucilage muda mufasa muga mula mule muni mure murexide murine musa musashi muse musha musica musicale
musique muta mutate mutating mute mutilate mutilating muting nabu naca nace nada nadi nadine naga nailing naka
nakajima nala nama namaquan nami namibian naming nana nanaimo nance nanda nandi nandini nandu nane nanga nani nanjing
nanning nansen naomi napa napoli naren nari narine narita nasa nashua nasi natale natalia natalie natasha nate nature
nazarene nazi nebula neda negan negate negating neha nema nemo nene nepa nepalese nepali neque neri neruda nese
netanyahu neti nica nice nicene niche nicu nida niece nika nike nila nile nima nina nine nipa nique nisa nisan nisha
nishi nisi nita nite nixie nixing nuance nuba nubian nubile nude nuke numa nuque nuri paba paca pace pacha padang
padawan padi paga pagan page paige paine paining paisa pakeha pala palace palate palatinate palatine palawan pale pali
palin paling palisade pana panache panama panamanian pancake panda pandan pane paneling pangasinan pani panini
panmixia panna panning panting paola papa papaya papi paque parang pare parentage parenting pari parise parisi pasa
pasadena pasha pasi pata pataque pate pati patina pawan paxiuba paye payin paying peice pence pending penman penna
penne pennine penning penta penzance pica picayune pice piece pika pikachu pike pilate pile pili piling pima pina
pinafore pinang pinata pinche pine pineda pining pinkeye pinna pinnate pinning pinta pipi piping piquance pique piqure
piranha piri pisa pisan pita pixi pixie piya poche poke polarize pole poli polian police policeman policemen
policewoman polina poling polite politicize politique pomace pomade pomo pomona pone populace popularize populate
populating pore posada pose posen posi positing pote poutine pouting puce puka puke pula puli pulverize puma pumice
puna pune pupa pupate pure puri purina purine puritan purusha pusha puting qiagen quanta quantile quantitate quantize
que quechuan queda querendi querida queriman quesada quetenite quezada qunari quran qureshi rance range ranting reba
rebalance rebase rebate rebuke recanting recapitulate recede receding recite reciting recouping recuse rede rededicate
redeye reding reduce refuge refuse refute refuting regaining regale regalia regaling regan regen regula regularize
regulate regulating rehabilitate rehabilitating rela relate relating relaxin relaxing relaying relegate relegating
reliance remade remaining remake reman remi reminding remixing remo remodeling remote rena renaming renan renata
rending rene renegade renege reni renin renne rennie renting renu repaying repentance repenting repin repique repo
repopulate repose repute requ reroute rerouting rerun resale reseda resenting reshaping reside residing resize
resuming retailing retaining retake retaken retaliate retaliating reticence reticulate reticule retina retire retune
reza riba ribose rica rican rice riche rida ride ridicule ridiculing riding riga rihanna rika riku rile riling rima
rimini rina rini ripa ripen risa rise risen rishi rita ritalin rite rouge rouhani rouse route routine routing ruben
rubin rude ruining rule ruling rumanian rumen rumi ruminate ruminating rune runing runnin running rupa ruse ruta
rutabaga rutile saba saban sabian sabina sabine sabo sabotage sacha sada sade sadie safari saga sagamore sage saha
saharan saidi saiga sailing saitama saiyan saka sakai sake sala salamanca salami sale salina saline salute saluting
salve sama saman samaritan sami sana sanada sande sandi sanding sane sanga sangha sangre sanguine sani sanitize santa
santana sante santini sanusi sapa sapo saran sare sari sarita sarong sasa sasha sashimi sasuke satan sate satine
satire satirize sawan saya sayaka sayin saying seba secede seceding secure sedan sedate sedating seduce sele selena
selene selenide selenite selina sema semana semen semi semiantique semite semolina sena senate sence sendai sending
seneca senegalese senile senna senpai sensa sense sensitize sentai sepa sepulveda sequan sequela sere serena serenade
serenading serene serengeti seri serine seta sewage sexing shaban shade shading shailene shaitan shaka shake shaken
shaku shale shama shaman shami shaming shana shane shani shanna shanti shaping shaqiri sharan share shareware shari
shashi sheba shebang shelve shemale shere sheri sheridan shiba shibata shibuya shigeru shikari shima shimada shimizu
shina shine shinichi shinigami shining shire shisha shite shouting shula shunning shunting shure shute sica sicilian
sida side sideline sidelining sidelong sidi siding sika sike sila silage silane sile silene silexite silica silicate
silique sima simi simian simile similitude simona simone simulate simulating sina sinai sine sinecure sire siren siri
sisi sita site siti siting siya size sizemore songhai soule sousa souza subacute subantique subaru subopaque suboxide
sudan sudanese suge suicide suite suiting suji sula sulu sumi sumo sunda sundance sundari sune sunken sunna sunni
sunning sunrise sunshade sunshine suomi supa supine sure suri susan susana susanna susanne sushi susi susu susumu
suture suzan suzanne suzuka tabata tabu tabula tabulate tabulating tache tachibana tada tadashi tage taha taiga
tailing tainan taipan taiwanese taka takahashi takao takashi takata take takeda taken takeshi taku takumi tala tale
tali talia taliban taluka tama tamale tamasha tami tamimi taming tamiya tamoxifen tana tanaka tane tanga tanganyika
tangerine tangle tangling tani tanka tannin tanning tanque tanquelinian tantalize tanti tanya tanzanian taobao tapa
taping tapu taqi tarantula tare tari tasha tate tatu tawa taxi taxila taxine taxing taxite tegan teheran telangana
tele telugu tema teman tenure tere terence teresa teri tesuque tete tice tide tila tile tiling timing timo timorese
timuquan tina tine tingle tingling tire titan titanate tite titi titian tiwari toucan touche toulouse toure touting
tuba tubing tubule tucuman tufa tuke tula tulane tulare tule tumi tumuli tuna tune tunica tuning tunneling tuque ture
turi tute tutelage tutu wabi wace wada wade wadi wading wage wageningen wahabi waifu wailing waite waiting waka
wakanda wake waken wala wale wali wanda wane wani waning wanna wantage wanting ware warehouse wasabi washi washita
watusi wawa waxing wayang wende wendi wodehouse woke woken wolverine woman women wore xicaque xinca yaba yabu yada
yakuza yale yama yamada yamaguchi yamaha yamashita yamen yami yana yare yate yehuda yelena yemen yeni yeti yezidi
younique youre youse yuba yuca yucatan yuga yuge yuka yukari yule yuletide yulia yuma yumi yuna yunque yuri yusuke
zaha zaire zaman zane zante zapata zaque zebu zeke zeta zhana zhenya zidane zika zine zinedine zulu zuma zune zuni
`;

export const ENGLISH_LOOKALIKES = new Set(WORDS.trim().split(/\s+/));
