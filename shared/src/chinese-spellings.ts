/*
 * Every syllable of Chinese in our letters (pinyin), and how the English voices are given it. Each
 * spelling was heard in ten voices, alone and inside names, by a listener that knows Chinese, and is here only where it was
 * heard better than the pinyin itself (docs/voice-eval.md, Chinese names). "v" is the ü of "Lü Bu".
 */

const AS_WRITTEN = `
ai an ao ei er bai ban bei ben bi biao bie bin bing bu pai pan pang pao pei peng pian piao pin ping po pu mai
man mang meng min ming miu mou mu fan fo fou fu dai dan dao dei di ding diu du dui dun ta tai tan tao ti tie
ting tu tun na nai nan nang nao nei niang niao nie nin nong nu nuo lai lan lang lao lei leng lia liang liao lin
ling liu long lou lu luan lun ga gai gan gei gong gu gua guai guan guang gun kai kan kong kou ku kua kuan kuang
kun kuo hai han hao hei hen hong hou hua huai huan huang hui huo ji jiang jiao jie jin jing ju jue xi xiao zhan
zhe cha chai chan chang chao che chen chi chong chu chuai chui chun chuo sha shai shan shang shao shen shu shua
shun shuo ran rang rao ren rou ru ruan rui ruo za zai zan zang zao ze zen zeng zi zong zu zuan zui zun zuo cuan
sa sai san sang sao se song su suan suo ya yao ye yong you yu yue yun wa wai wan wo mao wei sun cai zhao
`;

const SPELLED: Record<string, string> = {
  a: 'ah', ba: 'bah', pa: 'pah', ma: 'mah', fa: 'fah', da: 'dah', la: 'lah', ka: 'kah', ha: 'hah', zha: 'jah',
  ca: 'tsah', bang: 'bahng', dang: 'dahng', fang: 'fahng', gang: 'gahng', hang: 'hahng', kang: 'kahng',
  tang: 'tahng', wang: 'wahng', yang: 'yahng', zhang: 'jahng', ang: 'ahng', cang: 'tsahng', dong: 'dohng',
  tong: 'toong', zhong: 'joong', cong: 'tsong', feng: 'fung', deng: 'duhng', geng: 'guhng', heng: 'huhng',
  keng: 'kuhng', neng: 'nuhng', beng: 'buhng', teng: 'tung', cheng: 'chung', sheng: 'shung', zheng: 'jeng',
  reng: 'ruhng', weng: 'wuhng', seng: 'sung', eng: 'ung', ceng: 'tsuhng', fen: 'fuhn', gen: 'gun', ken: 'kun',
  men: 'muhn', wen: 'wuhn', sen: 'suhn', nen: 'nun', pen: 'pun', en: 'un', e: 'uh', ge: 'guh', de: 'der', ke: 'ker',
  te: 'ter', le: 'ler', he: 'heh', she: 'sher', ce: 'tsuh', ne: 'nuh', re: 'ruh', pi: 'pee', mi: 'mee', li: 'lee',
  ni: 'nee', qi: 'chee', ri: 'rih', si: 'sih', ci: 'tsih', shi: 'sher', bian: 'byen', dian: 'dien', jian: 'jenn',
  lian: 'lee en', mian: 'mien', nian: 'nien', qian: 'chee en', xian: 'shien', tian: 'tien', yan: 'yen',
  qiang: 'chiang', xiang: 'shyahng', diao: 'dyow', tiao: 'tyow', qiao: 'chiao', miao: 'mee ow', xie: 'shieh',
  qie: 'chee eh', lie: 'lieh', mie: 'mee eh', pie: 'pieh', die: 'dieh', qin: 'chin', qing: 'ching', xin: 'shin',
  xing: 'shing', ning: 'neeng', qiong: 'chyohng', xiong: 'shyohng', jiong: 'jyong', jiu: 'joe', niu: 'nyo',
  xiu: 'shio', qiu: 'choe', hu: 'hoo', zhu: 'joo', qu: 'chew', xu: 'shyoo', wu: 'woo', cu: 'tsoo', lv: 'lyu',
  nv: 'nyu', duan: 'dwahn', tuan: 'twahn', quan: 'chwen', xuan: 'shwen', juan: 'joo en', chuan: 'chwahn',
  shuan: 'shwahn', zhuan: 'joo ahn', nuan: 'nwahn', yuan: 'yuen', zhuang: 'joo ahng', shuang: 'shwahng',
  chuang: 'chwahng', gui: 'guay', kui: 'kway', tui: 'tway', shui: 'shway', sui: 'sway', cui: 'tsway', zhui: 'jway',
  qun: 'chewn', xun: 'shewn', hun: 'hwun', zhun: 'jwun', run: 'rwun', cun: 'tsoon', duo: 'dwoh', guo: 'gwoh',
  luo: 'lwoh', tuo: 'twaw', zhuo: 'jwoh', cuo: 'tswaw', bo: 'bwaw', mo: 'maw', dou: 'doe', tou: 'toe', gou: 'goe',
  zhou: 'joe', chou: 'choh', shou: 'shoh', sou: 'soh', zou: 'zoh', cou: 'tsoe', pou: 'poe', zhai: 'jye',
  kuai: 'kwye', shuai: 'shwhy', zhuai: 'jwhy', mei: 'may', fei: 'fey', cao: 'chow', gao: 'gow', kao: 'kau',
  can: 'tsahn', cen: 'tsen', xia: 'shyah', jia: 'jah', qia: 'chyah', zhua: 'jwah', xue: 'shweh',
  que: 'choo eh', lve: 'looeh', nve: 'nyweh', zhi: 'jih', rong: 'roong', yi: 'ee', yin: 'een', ying: 'eeng',
  jun: 'joon', zhen: 'jen', bao: 'bau',
};

/** Each syllable, and how it's given to the voice. */
export const SYLLABLES = new Map([
  ...AS_WRITTEN.trim().split(/\s+/).map((syllable) => [syllable, syllable] as const),
  ...Object.entries(SPELLED),
]);
