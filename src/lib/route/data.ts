/**
 * Roads to ride: how long and how high they are. Made from open data, once, and stored in few characters.
 *
 * `heights` are metres above the sea at equal distances of about 100 m, from the start to the end. They are written in
 * decimetres, each as the difference to the one before, in the characters of an encoded polyline. They come from the
 * height model of swisstopo (swissALTI3D), for Alpe d’Huez from IGN (RGE ALTI), along the roads of OpenStreetMap. Where
 * the road runs through a tunnel or over a bridge, the ground says nothing about the road, so those parts are bridged
 * with a straight line. The rest is smoothed over about 100 m, which is more than the model is off.
 *
 * The course in Thun is the one of 2027 on the organiser's map for residents, as of 14 December 2026. The way over the
 * roads of OpenStreetMap that was measured stays within 21 m of it everywhere.
 *
 * © OpenStreetMap contributors (ODbL), © swisstopo, © IGN.
 */

export interface RouteData {
  id: string;
  name: string;
  about: string;
  km: number;
  /** Ends where it starts, so it can be ridden more than once. */
  loop?: true;
  /** Villages and passes on the way, with the kilometre. */
  places: [km: number, name: string][];
  /** Its climbs, each with the village or pass on top. */
  climbs: [from: number, to: number, name: string][];
  heights: string;
}

export const DATA: RouteData[] = [
  {
    id: 'thun',
    name: 'Ironman Thun',
    about: 'The bike course of 2027',
    km: 89.612,
    loop: true,
    places: [[0, 'Thun'], [5.8, 'Zwieselberg'], [9.5, 'Amsoldingen'], [12.3, 'Thierachern'], [14.6, 'Uetendorf'], [17.6, 'Seftigen'], [25, 'Kirchdorf'], [28.5, 'Gelterfingen'], [36, 'Belp'], [41.7, 'Toffen'], [45, 'Rümligen'], [48.7, 'Riggisberg'], [54, 'Wislisau'], [56, 'Rüschegg Graben'], [60.3, 'Rüti'], [62.2, 'Plötsch'], [66.5, 'Burgistein'], [69.8, 'Wattenwil'], [74, 'Blumenstein'], [78, 'Oberstocken'], [80, 'Niederstocken'], [83.5, 'Reutigen']],
    climbs: [[2.4, 6.3, 'Zwieselberg'], [41.7, 49.8, 'Riggisberg'], [54.4, 62.2, 'Plötsch'], [70.4, 72.6, 'Blumenstein']],
    heights: '}|I@ABBDA?DEADC@@CEBAFBGCAIEQiAqAqAkBmBiBeB_B{@SB?EOMGDBMMI@C]qBqBqBsB}BoBoA_A[IaAmB}A?fAlAjAVi@_AmAa@Jn@VCm@cAc@ED`AbCdBl@lAz@JBRA]@h@h@n@Bi@o@Mh@VPRVZVVX\\b@d@XXVJEKIB^v@x@p@f@d@DeAiAi@c@a@_@MYo@k@[`AtBp@Sh@|@ZnAhAV@MNn@FDBVbBRo@eAgAyCoCsAqBcAf@hAlBzApAlBxAvBpCR_@OOkAu@z@fBfBbBzA`A`ArAxAxAl@GQWMEOm@[P|AxALFFBBBBB\\Tk@{AYy@_Aw@u@cBgCoASGIKIOk@cAo@YMMOMMSWWMJl@fClCKcEyEuBMt@`@a@}@_@Rz@ZKk@F`BQyBOGmAs@IGKKNbArA~@ZPRjAnDrE~ElFpEpCnA?_@J`@\\V?YUFLKUARHg@Sv@b@N[s@UNl@n@\\Ad@TWBJEEKGQORJME?Yi@JvAdBv@VRJHEGTX?MLVRBw@s@S[qAuB_BMMeAyAeAMIIIQYGJ?YYDLS]GDIMCJVHIII@JFEKSI\\XIMP`@\\NFYcA]D~@nAb@NKYu@eBmBgB{AaAy@y@c@e@y@u@u@kAcASEIGIIIIKo@mBuBuB{BgBu@a@g@cAiAy@]a@gAkAiAy@k@SI@Ia@{@_BgBcB}AaBcBqBaCaCgAYO_@gAaBkBiBiAYOOa@u@s@m@][UMIO[GLL@?JZNANRJFIHFGGLh@l@\\JZ|@bAl@d@~@lAfAx@l@h@h@j@z@v@f@j@d@t@j@\\PBSa@c@e@c@c@i@e@a@e@c@c@g@a@KYi@s@w@iA_@@We@i@i@i@i@o@w@w@q@m@q@_AeAuAqB_CuBu@HZXRAKUY_@U_@WWa@UOUYY_@_@g@s@u@s@i@a@a@{@}BoCmCwCuCsCqCc@jB~BxB~A`AbA|AnBpBvBvBxBvBrBtBtBrB|BdDhDjCjA?Qq@[NPFDBDB]cAu@c@UGUWCPx@tAbB`BPw@o@v@nClCvA`AjAjB`D`DvCvCtCrCpChCnCjChCjChCdChCdCzBrBfA`@l@`@b@l@@[i@o@m@u@s@Wk@iAaAoAmAiAwA_BiAu@gAgAcAgB_Ar@fBr@`@ZNFQ[]YUw@mAgAw@a@o@aBeAN`@JSw@]USK@UWKWm@I@_@o@YB`@@w@cAEbAxAtA\\I~@jCzBjAl@JOOLz@pAtAlA|@b@Rc@Mx@pBbChATe@S\\^l@t@bAnA`@?UWIHN\\^^\\MSY}@qAmAUJGUMZb@TTFvAdC^FHHDBCHHJRVLL?IFLLRBQJr@zAdBhBlBjBvAlApAXBHBBF?G?A@DACBA?B?C@EACAFJ',
  },
  {
    id: 'albis',
    name: 'Albispass',
    about: 'Short climb south of Zürich',
    km: 4.720,
    places: [[0, 'Langnau'], [2.2, 'Unteralbis'], [4.7, 'Albispass']],
    climbs: [[0.1, 4.7, 'Albispass']],
    heights: 'ecHy@{BsCkC}B}B_DiCgCqCaCyBsCmCqAu@kAsBcDuDuDsDsDmDcCcCuCeCqBeC}CgDeD_D{CyCqCgCqCsCiCmCqCeCaBuB_C',
  },
  {
    id: 'greifensee',
    name: 'Greifensee',
    about: 'Flat lap of the lake',
    km: 19.924,
    loop: true,
    places: [[0, 'Uster'], [3.8, 'Greifensee'], [7.9, 'Fällanden'], [12.7, 'Maur'], [18, 'Riedikon']],
    climbs: [],
    heights: '{_HFJLLPPLAKA??@LRNGs@Wh@N_@c@?`@WqADlBv@I[RhApA|@DYr@p@X]Bl@DWDXD?ASc@UMe@QCQKEMQJd@Xd@VNVZNUSMGO_@c@YYc@{@Lz@f@PBK]MJFGJXBMX\\Oa@a@WKEKMOOOAAKKKIII@TTLDEc@e@m@a@JV`@R?J@QSUS^t@`@GJl@j@v@z@d@BBL@GAC@^VFJD@A?C?ACOUKHFFFE]YOQQQQUWOQYy@qAu@w@Kz@FIE',
  },
  {
    id: 'oberalp',
    name: 'Oberalppass',
    about: 'Steady climb from Andermatt',
    km: 10.944,
    places: [[0, 'Andermatt'], [4.9, 'Nätschen'], [10.9, 'Oberalppass']],
    climbs: [[0.2, 9, 'Oberalppass']],
    heights: 'o`[k@s@sAyBqC_DaD_D_DaDuCaCwBeC{CaD}CmCyByBkCuCsCqCcCsBsBaCyCyCwCyCsCsB{B{CaDcD}CcCeC{CaDaDaD}CeCkC_DuCeCmCuCuCqCuCwCaCwAkAyAmBuBaCgCgCgCgCgCgCiCgCgCgC{BkBgBgBaBaBaBcBiBiBgBkBiBcBwAeAs@_@MEo@uAUCGOOHzA^BWoA{AW',
  },
  {
    id: 'zurich',
    name: 'Zürich hills',
    about: 'Close to the lap of the 2024 World Championships',
    km: 26.748,
    loop: true,
    places: [[0, 'Zürich'], [1.6, 'Fluntern'], [5.8, 'Witikon'], [8.8, 'Binz'], [10.3, 'Ebmatingen'], [13.3, 'Zumikon'], [19.5, 'Küsnacht'], [22, 'Zollikon']],
    climbs: [[0.4, 1.7, 'Fluntern'], [3.2, 5.8, 'Witikon'], [10.1, 11.1, 'Ebmatingen'], [20.1, 21.7, 'Zollikon']],
    heights: '}}Fy@gBqAm@MC_BsC}As@kAkCsDyFaHcEBlBdA`Az@h@f@l@f@LNp@bAhBHaAe@[_A{AcBcCgC_@GCUuBsDqDoDeDeDaD{C}CoCaCeCwByAeABn@aAsA]k@s@q@s@_Au@[YYKHb@jAdAj@DqAqA_@h@RuAKJXZZl@r@T]e@It@|AfBrAYiEqE}CuBi@Sc@_BmCm@l@HUKOdAfALg@UBT@B`@DIp@fCd@CXn@hAr@XBWc@g@a@g@uAs@lB`DLOVBCl@vB`EzF`CkB_FoBQDlBbCw@iDaDwA`@|@lAjChCnClCfCrFvErDbCbBfCnD~@XlA`D`EtC`CfClCjCjCjClClChCtBr@e@mAiBiAGc@cB{BcCkBcAu@g@Me@cAOl@\\RP?@b@hA~@z@bAx@xB|BzAd@p@lBpB|AtCd@CB@@??D@?GUW?BBBFLLB@?@CC?CM',
  },
  {
    id: 'huez',
    name: 'Alpe d’Huez',
    about: '21 hairpins, steepest at the start',
    km: 13.744,
    places: [[0, 'Bourg-d’Oisans'], [3, 'La Garde'], [9, 'Huez'], [13.7, 'Alpe d’Huez']],
    climbs: [[0.3, 13.3, 'Alpe d’Huez']],
    heights: 'q`MY[c@{BqEcF_F}EcF{E}DsDyEcF}E_FwEyDqDgDwDqEmE{E{EaEqDoEgDeBs@mCcEkDmCqCaEqDeCqCiE_F{DeCuCcEoEyDeD{BsC{DiCoC_C{BwCcEeDsBwByDyFsFiDeByBcE{F{F_FeDqDkEgD_CuByBsDaEmDoEaCe@iB_EaFeDcC{CcDkDmFeGsFsEiCmCmDmEsDmCqCwCcDqDsDsDuBcBwC_DeCcCaC{C{CaDyDwDgDaDsC{AyAuBaEeEqBmAkB_C}AI`@p@^',
  },
  {
    id: 'tremola',
    name: 'Gotthard, Tremola',
    about: 'The old road with its cobbles',
    km: 13.152,
    places: [[0, 'Airolo'], [6, 'Motto Bartola'], [9, 'Val Tremola'], [13.1, 'Gotthard']],
    climbs: [[0.9, 13.1, 'Gotthard']],
    heights: 'auU[i@}AqCmBGM]y@mA{AeBiBcC}C_D_D_DqCmBqCeDoCyB{CwDiDiC_DyC}BsCaD}CiCsC_DaD_DaD}CgCwCeD_DsCiCiDcDiCeDiDcDcDuCoAKg@gBuCsCwCuCuCqC{BqCsCmCoCcDgDgDiDeDgDkDqDoDeDaD_DkCuCaEwCaC{BiC{CcCmC_DuCcDqCeCsC{C}C{CkB_CqCiCmCwCqCyBsCuCqC}CgDkCmB{BkCgCmCiCoC{C{CsCoC{CgDkDuDcFoD',
  },
  {
    id: 'emmental',
    name: 'Emmental',
    about: 'Over the Lueg, then rolling',
    km: 33.826,
    loop: true,
    places: [[0, 'Burgdorf'], [4.7, 'Heimiswil'], [9, 'Lueg'], [12.8, 'Affoltern'], [17.8, 'Sumiswald'], [20, 'Trachselwald'], [24.5, 'Lützelflüh'], [27.7, 'Hasle'], [30.7, 'Oberburg']],
    climbs: [[5.8, 8.1, 'Lueg'], [10.5, 12.2, 'Affoltern']],
    heights: '{lI[QCQQGI@?GKMUc@UV]Ge@]_@q@uAsAi@KH]aAk@o@[U{AcCwBo@`ATq@d@t@u@_AUcBuDqCiAq@cA_B{Ak@SDl@t@qBwEkEkE_E_D{CoDuDqDiD_D_DyDwDwDaEoEiEmE{DiB?VNg@mAQm@}Ac@fD`D|BzC~C|Cj@IvCdFrFhFhFpFhEAwAmAiAmAuAyAaBuBwA_AaBoCwCsCqC}ADdB`BzB|CxCtCtCjCdARRTXh@GS[e@_@]Aj@dAdAfAjAdAdAfAdAbAfAdAbAbAp@f@^\\\\\\^^^^Ho@qAgBgBaAYIGIDl@fBzCdDbD~BVc@]`@z@TUcBgCqC}@A?GAlBlCnClCtCpCdBh@X\\RZl@l@VNHX_A}DuCG\\JHXlAbAn@r@^fAl@}@s@ZrA`Bt@U[b@bBn@t@`Bb@UZt@jBpBn@JDFJJJHLLLPPHJJLLFKc@Gx@d@HTHCDHFDHHNNNLNNHFDFLNHHPLJFDFNHDD?AJNNFBB?E@\\PNPH?GMBJPHFPPDVR',
  },
  {
    id: 'thunersee',
    name: 'Lake Thun',
    about: 'Once around the lake of your race',
    km: 49.244,
    loop: true,
    places: [[2, 'Thun'], [6.5, 'Oberhofen'], [10, 'Gunten'], [13.1, 'Merligen'], [24.5, 'Interlaken'], [28.5, 'Därligen'], [32.5, 'Leissigen'], [38, 'Faulensee'], [40.6, 'Spiez'], [44.5, 'Einigen']],
    climbs: [[15.1, 16.1, 'Beatenbucht'], [38.7, 40.4, 'Spiez']],
    heights: '}|ID?MKZMG?ACE@NJFFXp@c@_@Bo@c@ZK[Tb@ECLKMRHWg@k@m@c@GDNn@v@n@THASBNDIq@w@CX^TJRBK?Ea@_AiAm@VdBvAXAKBF?C@@CB?A?BGe@Gh@HA?CCKQe@i@Vl@`@RA?BCC@?ADCMFFAACD@?CKY[BVRNFAa@y@e@Yn@x@b@B?C@BA???c@kAuBiCuBmBqBmBcBkAw@I@?IW[YUSSSQ@^l@h@l@Le@k@g@a@ENVXTRNNPPLVZdAlBzBzBtBvB`CxB`A@E?BEYYJ@g@f@XSSSEMUQQKG@CGICBIK@@AFHVr@v@JQCAAFF@B@@H@@FDFBk@iAEpAn@YYTNJF@GOMOMOa@gAu@M`@z@~@x@FI?j@JCAa@{@}@QhArAPq@e@ISUSCNd@j@PS_AcAi@IFEm@[p@^EAe@a@D?CHt@|AfBj@BP`@a@UJ?I@f@IELo@MHHJBA??MWMKSIPVNF[m@mAm@vBbBLAE?B@CKKUA\\X@aAuB{B_CeAYMIAQuAcB}AcBgB_By@Mb@x@~@nAhAMk@cAkB{Ai@GHNJFHPRSm@Jr@x@r@t@t@t@v@t@t@x@z@n@l@n@n@f@\\VJHFJLJFDDDLPRXTRRLRXVHHH?DDEE??D@AA@CBBE??ECA@A',
  },
  {
    id: 'scheidegg',
    name: 'Grosse Scheidegg',
    about: 'Steep, and without cars at the top',
    km: 17.470,
    places: [[0, 'Meiringen'], [4.5, 'Zwirgi'], [7.4, 'Kaltenbrunnen'], [10.1, 'Rosenlaui'], [12.2, 'Schwarzwaldalp'], [17.4, 'Grosse Scheidegg']],
    climbs: [[1.5, 8.3, 'Kaltenbrunnen'], [12.2, 17.4, 'Grosse Scheidegg']],
    heights: 'wtJQY{@q@Vj@`@Sq@{@iAwAmAaAiDgFwF}FoF_FaFqDcEgF{DiD{EeGiF{DsF}GsG_GuF{E}EmFsFqFiFgFkFmFmDiCmDkEgEyCwBqCcE_FiFiFyEkEiEiEkEiEyDyCiDmEyD{BaBsBqCoDaDqCaDgD}DqEgE{CcBaA_@KGQYc@g@g@WWe@m@o@o@q@q@m@s@mAsCcEcE_E{CkCuCgDsDsD{CoAg@YKYg@w@_BmBcBoAsBuEsHeIyGgFeFqFyFaGwFqFiEmAMqBqEcFeEcDcEuEwEqE_FsEyDwDaEyDgDoDcEqEmEoDkCoD_EmD_D{CsDgEwDgDeEqEkEmE{DgB',
  },
  {
    id: 'klausen',
    name: 'Klausenpass',
    about: 'Two climbs with a flat valley between',
    km: 22.516,
    places: [[0, 'Linthal'], [12.5, 'Urnerboden'], [22.5, 'Klausenpass']],
    climbs: [[0.6, 9.6, 'Urnerboden'], [14.6, 22.4, 'Klausenpass']],
    heights: 'ixKWg@c@@Yq@}@}AqC}B_CaD_D}CcDaDcDaD}C{C}C{C}C}CeCiCcD{CkC{CeDkCcCiCaCkCgDmDoDcDuBeBcCmCmCkCkCkCkCmCsByBuCwCuCuCuCsCsCwCoCeCyCaD}CeDgDuCuCcD_DaD_D}CgDeEoCwB}@cCeDcDcD_DuCoCiCwCiDgDwBy@m@o@o@o@o@o@o@o@a@YUUSSEVd@Bg@aAmAwAuAgA_Au@a@KJNAIGGGGGGMOMi@mByByBsAERK[c@g@e@g@kAiB{BiCmCmCkCkCiC{BqCgCyCiDkDiDiDiDkDkD_DoCaDiDmD{CiCsCqCyCsCgDmDmDwBoAmAyAuCiDkD}CaCaC_DkDaD_DeDaDmCiCyCeCkBeC_DuCwBwBaDgDcDcD}C_CcCkC_CaCiCmCmCiCgCgCiCeBW',
  },
  {
    id: 'grimsel',
    name: 'Grimselpass',
    about: '1,540 m up, past three dams',
    km: 26.760,
    places: [[0, 'Innertkirchen'], [9, 'Guttannen'], [14.9, 'Handegg'], [18.8, 'Räterichsboden'], [26.7, 'Grimselpass']],
    climbs: [[1.6, 26.76, 'Grimselpass']],
    heights: 'ggKJKXMW[]S]g@e@e@e@g@g@m@m@s@yA_CkCyB_Ac@u@oCaEyD}D{DgDiC{@FHEEMu@iByCiDgDgDkDsDqD}CoCoCmCkCaCkAOOW_@{@gByB}BqCqDiD{C_DaDwCsCgCkCkD{D{Dw@cBiEeEuDkD_DaBSCCEWMYc@a@{@aAoB}CqCuAC~@NyAeCkCmCaCuBgB{AqAkByB_CcC_CaCmBs@iAqCmDkC{@Ma@yBaDuCuCyDqFaEqBg@{@wAwAmAuBqC_DaCqCaDuAoBcDcDaDaDaDwCuBwAiAq@UQSi@gB}CeDcD_DoCoDuEmFsFqFoFqFqFwFiFoAeAmDsDyDwDoDkDiDsD{DoDuBgC}C{CaCkC}D}DuDwD}Cq@AAEACCCCCCCEi@sCkDaDqDyDuDsDaEiDeD{DiDeD}BkBkCmBODA@UwBcDcDcDcDaDiCyBqCaDeDqDuD{CiCcDkDmDsDgDcCsCaDaD_DkC{BiCyCaDgDmCy@',
  },
  {
    id: 'zurichsee',
    name: 'Lake Zürich',
    about: 'Two flat hours',
    km: 65.967,
    loop: true,
    places: [[0, 'Zürich'], [6.5, 'Küsnacht'], [15, 'Meilen'], [21.9, 'Stäfa'], [30.2, 'Rapperswil'], [34.6, 'Pfäffikon'], [45.5, 'Wädenswil'], [51, 'Horgen'], [55.4, 'Thalwil']],
    climbs: [],
    heights: 'i~FFD?KFB@BBAA?EMMECCC@VRF?CAA??CC@CB?E??@?A?@C@?????@A@???@AKQSGJN@SQM@?@@BDDACECNLA?EQUKR\\LK_@a@Y@z@`AHA@?A?BA??BB?AA?@A??EADB?@?????A??@ACB@?CIB@?F[]RVL?EGGKUCX\\BCAA??AECHBA@@BAUSABA?NNJ@?C?@CAAEWBXDA@AIKMDRH@@??@?A@@?@E@B?E?AA@?AE@DBD@IKIC@DFDBAA@CMEBB@@@@AGE@B@G@JA[e@a@c@]WCd@l@V?i@i@JHSXj@Eg@u@?l@^Ua@VhA`AZCA?M_@IC]WP\\h@T?CGNj@k@[AC^Rg@HH?@Oy@{@IJPJEO[WD?TVWm@ALTTTL@OUO?PFD\\h@f@VDEKAENCQWuAcA@PLVx@l@LCY?p@DOMQFX@D@IKD@CLHm@]HLLLJEBJGOADGZBM{@q@]][NOa@AA?\\lAbAZFFD@MU@RPDACADB@DMYBT@IAH????IQALFCDBAGKEDDBKSICAEFRH@BD@EKEB@BFHF@AKYWEMw@eAk@IIGL`@~@jAd@Ee@YVV\\ZUu@w@q@a@Md@v@lAz@DBB@?????@A@BCC@???A@A@@?@AC@A?B?A@BAAAB@?AA???@??A?CDEY_@O?DFJPJ?@?E@HF?GDFB??A??EYWLP?ABJDMMB^\\gAOLCUe@QLFIOY]UOHC?|AhBN@ABF??ABEGZ[@G',
  },
];
