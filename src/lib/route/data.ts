/**
 * Roads to ride: where they go and how high they are. Made from open data, once, and stored in few characters.
 *
 * - `line`: the way over the map, from OpenStreetMap, as an encoded polyline (latitude and longitude, 5 decimals). Points
 *   that change it by less than 5 m are left out.
 * - `heights`: metres above the sea at equal distances of about 100 m, from the first point to the last, encoded in the
 *   same way in decimetres. From the height model of swisstopo (swissALTI3D), for Alpe d’Huez from IGN (RGE ALTI).
 *   Where the road runs through a tunnel or over a bridge, the ground says nothing about the road, so those parts are
 *   bridged with a straight line. The rest is smoothed over about 100 m, which is more than the model is off.
 *
 * The course in Thun is the one of 2027 on the organiser's map for residents, as of 14 December 2026. The way over the
 * roads of OpenStreetMap stays within 21 m of it everywhere.
 *
 * © OpenStreetMap contributors (ODbL), © swisstopo, © IGN.
 */

export interface RouteData {
  id: string;
  name: string;
  about: string;
  km: number;
  /** Villages and passes on the way, with the kilometre. */
  places: [km: number, name: string][];
  /** Its climbs, each with the village or pass on top. */
  climbs: [from: number, to: number, name: string][];
  line: string;
  heights: string;
}

export const DATA: RouteData[] = [
  {
    id: 'thun',
    name: 'Ironman Thun',
    about: 'The bike course of 2027',
    km: 89.612,
    places: [[0, 'Thun'], [5.8, 'Zwieselberg'], [9.5, 'Amsoldingen'], [12.3, 'Thierachern'], [14.6, 'Uetendorf'], [17.6, 'Seftigen'], [25, 'Kirchdorf'], [28.5, 'Gelterfingen'], [36, 'Belp'], [41.7, 'Toffen'], [45, 'Rümligen'], [48.7, 'Riggisberg'], [54, 'Wislisau'], [56, 'Rüschegg Graben'], [60.3, 'Rüti'], [62.2, 'Plötsch'], [66.5, 'Burgistein'], [69.8, 'Wattenwil'], [74, 'Blumenstein'], [78, 'Oberstocken'], [80, 'Niederstocken'], [83.5, 'Reutigen']],
    climbs: [[2.4, 6.3, 'Zwieselberg'], [41.7, 49.8, 'Riggisberg'], [54.4, 62.2, 'Plötsch'], [70.4, 72.6, 'Blumenstein']],
    line: '{{g|Gaypm@j@@?l@lS~@~N^nTGjO~@pBf@bCnAzQvOdEbBzALnEw@lAk@|@}@rGoMxCgEzBoEvAyAzB?bC}E\\mArCuDhG_LhBmBnAHvGrExElIdCrBpATpEU|M}D`A\\lOdKgEfTg@?iBq@_DxHyBlCcB~C{F~GkAbC_AjFGlDJbFk@tGiBrDEhBQv@sD`DiC~@yBpBg@~@q@fDeAlCmF`IuAjAaAhBuBxJKtDu@zD_@bFgB`FuBrDoDfNmHbUcEpQgIhRc@tDH`@~@jAJjA_E`GkB^eCcBgACaIrCuL`HqBvBaAkAiCU_MJ{CxAs@IgH~E_DpDcCnBcr@lh@sDxBmDrA}E~@eNjAqGzA{DFkC_@Mn@uAIo@R_BbEiAr@}LK_GpA_Rb@Gf@iBtCyIhJoC`BoC^_GeBQn@]ZoNlBmE~AeBlAg@pA[V{ItBqAn@mCo@sBByDlA{C`CkAIcBf@sAbBcAbEiAxB{AxHk@bAoA\\gLyAwDLkCn@qE|BiC~C_AxBOhAUdFFhD[rESr@aFdIqDtLgAxKFbJk@jD]Z]}BkBeEe@qBMgDNaGo@uDqA_Dg@o@_Cy@uD_EkEoC{@cBUsACwAlAcH`@cF\\{AtIoMd@sAVgBIoDmCeOe@_NBuBR}AvL}TnB}ExAKb@a@ZoFKa@_Ii@{SWwHtAeF~Cc@?_BaAi@DoAr@q@~@iCpHm@t@eJnBqBdA_AlAWAEj@_NvWaChJw@jByCjDkCdAuFf@iCr@wUpPgNzDuJxEsIzB{KjEqCrBi@dAk@|Cm@vA{AjB_ClAg@r@KhBf@jDDzAaA~A]`By@hFa@tH]dCmDxKsBjDcFvGaIbFgJzJ_BZgHsB{@Mm@LaIhNiJxJ_DvJgHxNiG|QsApByGhGqEbGu@~AqAnFgH|e@iA`EcClF_BfFq@jAkDdDkGhJ{BfCwHlFmEbBcd@~FmEdAuCfBoHy@iElBkCj@gO]iWIaFu@_FTsFGqAVyJjFmCZcKyAuNl@gCKwGqB}GkDmLaAsAZ}SnJ}Dx@yGrC}@t@_B~Dg@f@o@CwCuAc@gAmE{DQe@QXJXOjAq@`CmDxI_BlD{BfB_AhBWnAc@bIk@zDYJDb@SfAgEfMsBrDuDhEiAtDgHpIeGbMYH?X\\F|B{C`FwC|FgHhIgF~HyKfAeAbB}@lIcC|J}JdFuCzBk@pTDtCSnFn@|Dk@vABbKxCzEfEdDdBdEnAlG`@zEpAlCBzEn@rDC`AZlDpCtAb@tHFfOzClEb@pGnAbBCdMcBtWwEbCOxRhCvK`E|ALpEk@nGmDb[iHnHeDdBc@`CXpFdD~BP|A_@nNoIxA@fC|@dADjWyDfKkFrXoFbNcHlFz@p@Cx@q@`AiBf@WhA@nBl@bEiAv@BjA|@nB|CzBzAvAOvEcCdBX~BnAfA`Af@lAvAxHzCxJPvBArBcAnJTvDr@pBtBjDtAbDbAfDn@pDRlEL~VEvAg@|C?bAd@vDQzG|@vELlCaDz]_@zA{KtYeChJaB|ImBnOwHzcASzGJ`HlEfi@GhEkArPBlCdAhN~BxIj@xE`ArCX]Y\\t@tBzDzDbE`IL|Au@pIKlIP|AhBvB|EnCpEvIrBzB^rAjBj_@KtKo@zEvBZvZ^zGi@~@Jz@n@pExGvOfOpMnE^Ql@{Ar@{@hRsKbB_E|FqGhB}D`BuFHiGfCiMxIsS~@kDt@qPKwIPeAf@{@`BkAr@cCp@iAhBoBxEmD`@u@H_B]wXPyDx@yEBmAaBqk@@_Dp@{JrBiLnAwYd@kBb@OF}IIcCWyB{@aDyHiMgFaQoEgLuBmDwAgGcBqEIiANwCQcDmAcEFk@x@iABu@qAiE_@mDy@qD{CaKyDmYyA}CgAu@sBUuGrA{@n@_AvA{BrFuAp@kGi@uC{@iDQyCkCi@MwEp@{Cs@iA@_Ax@iCxFeA`AgAZ_BEqAq@aAgAFcAlRoS|B_BXw@`@yCx@kCjFaHnAa@lCF~GkBpEaIvAyApBcAd@m@|@aDd@iGdAaHd@wNE{Qj@kDfAoBdDwCh@cBr@_GlAqBpAi@dBLbD|C|@\\`Dc@`D?l@k@nAyD~CoCdAqEzCqBhDwFx@c@jD^b@c@L{@Qy@iBgA}@uAsEq@UsAb@gA~CCzBuBEMDLrC]vCkCdDgAfBaBd@IpCnAtAnC`AdAtE\\tCfC`FxA|D?xFjBzBy@zCi@b@y@B{AfDlEb@Vd@Y~AwG|AgBvAa@rKpBtNuAfAw@dBoCdEoArGgFpAm@nCa@rKNrDkAbFEzCsAxD?nEcAjCwA~@eAvCcHhBuCpHeGhHkMjDmD~By@vPWvE{@v@y@V?Bi@zBwBrI_CnAu@nAcBlE_J|@_@dLaJnBs@hJk@hB_Av@y@jA{BdEwLtIiTrB{CtDkDh@{@zHmNzD{JbFoFjMsFr@w@lAuCfDkLn@_DfAqZl@{H\\kBjDsK`DcO`DoIjAkE`F_j@dAuFjEuNzBoDfEcD~EU`Au@pJ_RdBuEpAyFpAoJnA{NMqDqAyF]uCGcELsCr@yClJiZ`SorAhDwOxByOj@aCvIkWdB}CvHqK~CuCbBaCuB}IuCaEwCqD{NsL@qDkNwFwYmRiA?oLvDiDTyBUeCsBsEgI}HgFgANqA`BiG~KsCtD]lAcC|EaCBqB`CoAhCsA\\qAbEsGnMmBzAsCt@uCHoE}AqRePcCoAqBg@cM{@q[As^yA?e@|AMDO',
    heights: '}|I@ABBDA?DEADC@@CEBAFBGCAIEQiAqAqAkBmBiBeB_B{@SB?EOMGDBMMI@C]qBqBqBsB}BoBoA_A[IaAmB}A?fAlAjAVi@_AmAa@Jn@VCm@cAc@ED`AbCdBl@lAz@JBRA]@h@h@n@Bi@o@Mh@VPRVZVVX\\b@d@XXVJEKIB^v@x@p@f@d@DeAiAi@c@a@_@MYo@k@[`AtBp@Sh@|@ZnAhAV@MNn@FDBVbBRo@eAgAyCoCsAqBcAf@hAlBzApAlBxAvBpCR_@OOkAu@z@fBfBbBzA`A`ArAxAxAl@GQWMEOm@[P|AxALFFBBBBB\\Tk@{AYy@_Aw@u@cBgCoASGIKIOk@cAo@YMMOMMSWWMJl@fClCKcEyEuBMt@`@a@}@_@Rz@ZKk@F`BQyBOGmAs@IGKKNbArA~@ZPRjAnDrE~ElFpEpCnA?_@J`@\\V?YUFLKUARHg@Sv@b@N[s@UNl@n@\\Ad@TWBJEEKGQORJME?Yi@JvAdBv@VRJHEGTX?MLVRBw@s@S[qAuB_BMMeAyAeAMIIIQYGJ?YYDLS]GDIMCJVHIII@JFEKSI\\XIMP`@\\NFYcA]D~@nAb@NKYu@eBmBgB{AaAy@y@c@e@y@u@u@kAcASEIGIIIIKo@mBuBuB{BgBu@a@g@cAiAy@]a@gAkAiAy@k@SI@Ia@{@_BgBcB}AaBcBqBaCaCgAYO_@gAaBkBiBiAYOOa@u@s@m@][UMIO[GLL@?JZNANRJFIHFGGLh@l@\\JZ|@bAl@d@~@lAfAx@l@h@h@j@z@v@f@j@d@t@j@\\PBSa@c@e@c@c@i@e@a@e@c@c@g@a@KYi@s@w@iA_@@We@i@i@i@i@o@w@w@q@m@q@_AeAuAqB_CuBu@HZXRAKUY_@U_@WWa@UOUYY_@_@g@s@u@s@i@a@a@{@}BoCmCwCuCsCqCc@jB~BxB~A`AbA|AnBpBvBvBxBvBrBtBtBrB|BdDhDjCjA?Qq@[NPFDBDB]cAu@c@UGUWCPx@tAbB`BPw@o@v@nClCvA`AjAjB`D`DvCvCtCrCpChCnCjChCjChCdChCdCzBrBfA`@l@`@b@l@@[i@o@m@u@s@Wk@iAaAoAmAiAwA_BiAu@gAgAcAgB_Ar@fBr@`@ZNFQ[]YUw@mAgAw@a@o@aBeAN`@JSw@]USK@UWKWm@I@_@o@YB`@@w@cAEbAxAtA\\I~@jCzBjAl@JOOLz@pAtAlA|@b@Rc@Mx@pBbChATe@S\\^l@t@bAnA`@?UWIHN\\^^\\MSY}@qAmAUJGUMZb@TTFvAdC^FHHDBCHHJRVLL?IFLLRBQJr@zAdBhBlBjBvAlApAXBHBBF?G?A@DACBA?B?C@EACAFJ',
  },
  {
    id: 'albis',
    name: 'Albispass',
    about: 'Short climb south of Zürich',
    km: 4.720,
    places: [[0, 'Langnau'], [2.2, 'Unteralbis'], [4.7, 'Albispass']],
    climbs: [[0.1, 4.7, 'Albispass']],
    line: 'wvr_Heucs@_CFK|AaAx@uAtC_@bEChLzApDlBtObArDRpBMhA[p@_FfCi@r@Sx@I|@FxA`BvHDnCMhBbIdBrGr@v@EdDqBrDaErJgG`ETdDk@XNB^S\\qDdAaBxAmD~GIx@b@f@lDuDfAo@pEZ`Gw@p@g@hAiBrCy@zDz@pCORn@Mf@cD`Cw@tADz@T^jBFd@b@?bBg@jCu@xBuBtDk@hE[z@qA|AeBx@Od@Zh@hCs@jAL`BhDRhB',
    heights: 'ecHy@{BsCkC}B}B_DiCgCqCaCyBsCmCqAu@kAsBcDuDuDsDsDmDcCcCuCeCqBeC}CgDeD_D{CyCqCgCqCsCiCmCqCeCaBuB_C',
  },
  {
    id: 'greifensee',
    name: 'Greifensee',
    about: 'Flat lap of the lake',
    km: 19.924,
    places: [[0, 'Uster'], [3.8, 'Greifensee'], [7.9, 'Fällanden'], [12.7, 'Maur'], [18, 'Riedikon']],
    climbs: [],
    line: 'gt~_Hgwet@Je@USw@z@GbAwDdJwA|Iu@bIWPHn@]|BoAnEkBxDwBrCuAdAwCrAe@EmAdAg@CYj@mVjPLj@KtA{AxFkDfE}IxUeD~EeBzDW`Ak@|Hc@bIExDgA|Pe@~AaE`Go@bBYvBUnHm@~BLb@Mc@y@tDOvF\\RfAdDbBlIeCdFk@\\Kj@sAdB[vFYnAaEpIuFxC}BxF_AjA}TfLaBl@iBDiAz@eEjLkDjHa@fB]pF_@~BeMr`@_BvLcEnRVfAIfC^tMx@xExAlCpAtAfIpFjCdCJd@hA^xMdOHh@TObCtAbJfKPr@XMB{Cb@oFpB}K`AkB`CwCfBmH`CyD~@u@jDkAtGiFrRoWz@q@jJqDpBuA|KkLfOgQv{@eg@jGkHdGwDnGkHlCaCdKkPnDuE|BiHv@{AlB}B~BmA~DgA|BoAzL_KjH{KlBkBbHaE`JgExHqGxU}`@nKy]^mDJeKT{Az@wBmm@wz@gCwAIo@a@NmBq@}OaD}Gq@gAe@eCGiBgA_Co@Qq@e@Vql@gQkFcBwIaEeF~AwA?mAg@eB}Ac@s@k@uBkAkAeDaBw@z@AZRTn@s@',
    heights: '{_HFJLLPPLAKA??@LRNGs@Wh@N_@c@?`@WqADlBv@I[RhApA|@DYr@p@X]Bl@DWDXD?ASc@UMe@QCQKEMQJd@Xd@VNVZNUSMGO_@c@YYc@{@Lz@f@PBK]MJFGJXBMX\\Oa@a@WKEKMOOOAAKKKIII@TTLDEc@e@m@a@JV`@R?J@QSUS^t@`@GJl@j@v@z@d@BBL@GAC@^VFJD@A?C?ACOUKHFFFE]YOQQQQUWOQYy@qAu@w@Kz@FIE',
  },
  {
    id: 'oberalp',
    name: 'Oberalppass',
    about: 'Steady climb from Andermatt',
    km: 10.944,
    places: [[0, 'Andermatt'], [4.9, 'Nätschen'], [10.9, 'Oberalppass']],
    climbs: [[0.2, 9, 'Oberalppass']],
    line: 'kqs{G_sms@SaB]aAzGaEo@}@}AMQa@D_@f@M`Al@n@?h@e@ZoBGyBc@mBc@w@{BmBa@_AAqBp@eDIqBi@}@g@Qo@Fi@`@u@xBk@vHg@|@o@La@Q]o@G}@vAiIhDiLh@yGrBsDBqAc@g@s@RoDhNoIhOyChCe@Fc@YK_ALa@|CgBv@{@zEyMJiAGkBuAwEUiCLaCvAyFAi@a@]_@Zk@vDoBjEYbEy@zDk@pGaBpGk@PS[Am@p@uEPyCO}JPuLIoDw@sF]m@o@Aa@fA@bEgAxFd@rFUh@e@Ii@uDeAoDUkBOsL{@{Nu@wRcAqH_BcH}K}ZiGoHuTm]}LsNiC{E{CiIq@}@mEkDk@iAw@}CsB}N{CcLoAoOkBiIKmLaIs[mB}KcJmp@EeDb@gOTwBn@aCzBoE|B{BhAQfBf@z@@M`@SD',
    heights: 'o`[k@s@sAyBqC_DaD_D_DaDuCaCwBeC{CaD}CmCyByBkCuCsCqCcCsBsBaCyCyCwCyCsCsB{B{CaDcD}CcCeC{CaDaDaD}CeCkC_DuCeCmCuCuCqCuCwCaCwAkAyAmBuBaCgCgCgCgCgCgCiCgCgCgC{BkBgBgBaBaBaBcBiBiBgBkBiBcBwAeAs@_@MEo@uAUCGOOHzA^BWoA{AW',
  },
  {
    id: 'zurich',
    name: 'Zürich hills',
    about: 'Close to the lap of the 2024 World Championships',
    km: 26.748,
    places: [[0, 'Zürich'], [1.6, 'Fluntern'], [5.8, 'Witikon'], [8.8, 'Binz'], [10.3, 'Ebmatingen'], [13.3, 'Zumikon'], [19.5, 'Küsnacht'], [22, 'Zollikon']],
    climbs: [[0.4, 1.7, 'Fluntern'], [3.2, 5.8, 'Witikon'], [10.1, 11.1, 'Ebmatingen'], [20.1, 21.7, 'Zollikon']],
    line: 'gkb`Hy`ds@w@n@e@YcD_JuIqIkApAoAn@eHqGmB}GcAaGDOoAwFe@iDFWQSiB_ImAgJ{AmEKaFPe@tIoEz@y@f@{A`@_Dr@_Ah@JvBxBzCXx@k@fBiFb@k@jIFHAA}@@|@p@KpLmGXTxAnEhCaKtCuBbE}D`F{HvCkLTcIY}@}DyBuCKyDkAWYIaAZy@hDcApFeCrCeHxFqR|EoNZ{DNiSMgCmCwTgCiKaBsMsCsPc@eFg@eLoB_Rm@uKqA{e@y@kOTyLxBsJz@gFtE{Nf@Zb@EnEaDbEmI|EeIpE_FVqFnE{Hp@cUxAyJrJ{Mh@S|ADn@[Rg@n@XxA@vArBhBkBjAk@zCiDnCiBl@R~@iBvCmDjGfEhAzB`@lBm@|FCnCdBzDdAX|EoAn@NvFdMpGhDpB`DnBbBbBjDbA~ICrGfBlJj@nWv@dDgFvKMp@rDpF|DdDF`@TExFnFjCeI|CuFrDkDhJ{EvBaBxDgE`DsGfGzB|B`@lAIbBmA`IiOtBeFpAmHlCsJb@_@b@FnA`Bz@bDo@hDd@nBJzDf@hCIxDm@fCYdCu@|JEfS\\x@`BvAJx@}ApEClBr@lFlBnHdAj@f@bA`@bFjA~En@vGxBrEBt@}@zDHpD[|CEdCTlDQzCF`AtDbHbEvMnBrDxDjE_@rNv@xNTr@|@^dK`B|Co@^d@?jAaNpNcEjMoBbBUbByCbDoBpAaEbAKOSNmCIoJzFmGvBYUU`@eDTwF\\aFCy@b@qHpHw@TwCAoFxB_Gf@oFvAmGfD}DfEoGtCRtDSbC]p@kDfDmB|DoCn@yGMWSAd@y@zAuAfEgCbA{GzFoBrDkKbLm@xAs@|D}@pBiJfLuFbFeKhLkGzKgAzD}AbKqB~E{AhBce@|ZiT|KaKzEkAWw@iBYAg@l@',
    heights: '}}Fy@gBqAm@MC_BsC}As@kAkCsDyFaHcEBlBdA`Az@h@f@l@f@LNp@bAhBHaAe@[_A{AcBcCgC_@GCUuBsDqDoDeDeDaD{C}CoCaCeCwByAeABn@aAsA]k@s@q@s@_Au@[YYKHb@jAdAj@DqAqA_@h@RuAKJXZZl@r@T]e@It@|AfBrAYiEqE}CuBi@Sc@_BmCm@l@HUKOdAfALg@UBT@B`@DIp@fCd@CXn@hAr@XBWc@g@a@g@uAs@lB`DLOVBCl@vB`EzF`CkB_FoBQDlBbCw@iDaDwA`@|@lAjChCnClCfCrFvErDbCbBfCnD~@XlA`D`EtC`CfClCjCjCjClClChCtBr@e@mAiBiAGc@cB{BcCkBcAu@g@Me@cAOl@\\RP?@b@hA~@z@bAx@xB|BzAd@p@lBpB|AtCd@CB@@??D@?GUW?BBBFLLB@?@CC?CM',
  },
  {
    id: 'huez',
    name: 'Alpe d’Huez',
    about: '21 hairpins, steepest at the start',
    km: 13.744,
    places: [[0, 'Bourg-d’Oisans'], [3, 'La Garde'], [9, 'Huez'], [13.7, 'Alpe d’Huez']],
    climbs: [[0.3, 13.3, 'Alpe d’Huez']],
    line: 'wj`rGunzc@e@@aBzCaGeJg@YiHhBeFb@gA^mBIuATaE|AqABgGeAAc@LKrC`@rBk@rDaEbAiBdFy@bIuDJ_@MMcFhBiA[GSRUt@`@f@GtB}BnDcBBe@UIoCl@kAv@sA?yAd@eDIEWNSbARp@IfEeDFo@oBwBiEcAcBuBuCsAcCuEuFuFOh@pBzBbAdCE`Ij@`CI^SCw@{Bm@aG_@eAeAsA_DcCoB[[e@YqBFaAp@gA`@yBzC}FMe@iAdB_D`Cw@rAwBZg@b@s@zCr@jDWXgA}E?{CLaAVe@tBw@v@oBxBcDbA}@DUKQyFrFoD~@cBvA{ArFEv@RzBy@~CS]b@yBm@qC?sBb@eCR}CfB_DhDoBp@KJ_@YWcAx@}HtBuFlLTpB@pBVhA?VWFc@kC}@iCD{DnByHViBn@aBlAwA@i@_@a@wASeBwAeEqBkDEeB]g@a@Om@Js@xAo@\\m@R_CE{@aCiIcAiBk@aCg@}@eC{LSIOTj@|AF~@[|RM~@{@k@sAkCCsEsAwKEwBOUQXHpE}AlEu@d@iEz@sA|@gDnDOa@F{@rAqAvBuFjBkDp@uFL{Db@{DdAgDOi@c@Pa@`CiBlFa@rB{AhCkHdD[GEe@LY|Bk@rBoC`AgDBsCv@uDd@{DZq@|AiA`@iAHkAUgAqCmDcAqBc@{DDgA\\mAGa@iBu@iAmCeGoEaCcF{@g@y@VkAzCq@?y@m@e@FeKjKiAb@E^`@v@J`AJfGMdA`BrAh@_DD_E',
    heights: 'q`MY[c@{BqEcF_F}EcF{E}DsDyEcF}E_FwEyDqDgDwDqEmE{E{EaEqDoEgDeBs@mCcEkDmCqCaEqDeCqCiE_F{DeCuCcEoEyDeD{BsC{DiCoC_C{BwCcEeDsBwByDyFsFiDeByBcE{F{F_FeDqDkEgD_CuByBsDaEmDoEaCe@iB_EaFeDcC{CcDkDmFeGsFsEiCmCmDmEsDmCqCwCcDqDsDsDuBcBwC_DeCcCaC{C{CaDyDwDgDaDsC{AyAuBaEeEqBmAkB_C}AI`@p@^',
  },
  {
    id: 'tremola',
    name: 'Gotthard, Tremola',
    about: 'The old road with its cobbles',
    km: 13.152,
    places: [[0, 'Airolo'], [6, 'Motto Bartola'], [9, 'Val Tremola'], [13.1, 'Gotthard']],
    climbs: [[0.9, 13.1, 'Gotthard']],
    line: '_r~zG_bqs@USaB`V_ApEy@~YVvF|AjNbBdVdEvUpC|LZnDHnEa@Gg@wCqBiF{AiCuCkDg@M_@\\AjA`@lBWv@a@?eHuJa@WEb@xA|Bb@vBLjGj@tDERSA{BaLiHqIWGC^vChEv@~B`EjX`AxKQLMYqAqKe@}@sCqCuBcJUEETn@~Cf@jHjB~EK^eBeCiAqGeBcF_A_A}BmAuBaC_@PIb@[dMaClFYxD^|Fr@|Bj@^h@EZi@VaCd@WVJ~BxHHpCTl@lCr@fBdAVZCj@_@D_AaAm@SgETKFHZlAEnCt@FXoDEeIjDwCI{Bd@}BlBgBl@w@?aBy@wAsBw@c@qDh@_@VoAbCq@bEqApWy@bBUzAeB|Aa@rCq@hBQOt@eBGS_BlDEe@hAoCEWS?{AbDsB|GSNK_@b@cCQSi@xCErBY~@KKBuCReCSEc@pDcAtA[jBODGYdBqJAWSCYjBiAfBi@rCO`Fa@bAqB|AGYj@oAQOs@pBFnBILo@oBEmBZw@zAoAI]kEnB]x@QnCa@j@iDHFYrBi@\\mCNyDjAkBtBwA?a@_FnCYh@a@`DS`@}@Bu@`@EWb@a@MY_AjA]E?q@bA_@C_@{BjAc@@Og@Ha@xBg@HSOUuAS}@`@i@UGk@Zo@dBh@PYmB{A{@uA_@qAsAwKk@k@}KhFg@p@eFzLcAxDmCXU|@QA',
    heights: 'auU[i@}AqCmBGM]y@mA{AeBiBcC}C_D_D_DqCmBqCeDoCyB{CwDiDiC_DyC}BsCaD}CiCsC_DaD_DaD}CgCwCeD_DsCiCiDcDiCeDiDcDcDuCoAKg@gBuCsCwCuCuCqC{BqCsCmCoCcDgDgDiDeDgDkDqDoDeDaD_DkCuCaEwCaC{BiC{CcCmC_DuCcDqCeCsC{C}C{CkB_CqCiCmCwCqCyBsCuCqC}CgDkCmB{BkCgCmCiCoC{C{CsCoC{CgDkDuDcFoD',
  },
  {
    id: 'emmental',
    name: 'Emmental',
    about: 'Over the Lueg, then rolling',
    km: 33.826,
    places: [[0, 'Burgdorf'], [4.7, 'Heimiswil'], [9, 'Lueg'], [12.8, 'Affoltern'], [17.8, 'Sumiswald'], [20, 'Trachselwald'], [24.5, 'Lützelflüh'], [27.7, 'Hasle'], [30.7, 'Oberburg']],
    climbs: [[5.8, 8.1, 'Lueg'], [10.5, 12.2, 'Affoltern']],
    line: 'oef~Gkzpm@L\\JEpCyEPfAVFDg@hDmFl@y@|@_@zGn@tAl@d@h@j@|AFvA[vBZPdB[tVkRlHqInD_G`Am@dB[d@a@Zu@FcBQiA[i@wBuAyEyFoFeIw@qBoD{NkBaF}BiBkGmIuAoCkJyIcL{OwCqC{BiDwAmEeCsB{DaGoCwBuAoBcEgD{BeD}@m@Mu@w@gAe@ScB@_@[_AoCMwAq@cCyAqIoEoP{A}Mi@cIcAgELqCAoIXi@tAa@T}@gA{F?aCe@sCS{GJqEx@gCNgCh@{CDcDc@}LVy@jAsAn@cBd@MnCX\\SPk@MaAmAiDsAcKs@EeBdBWCUo@F_Ad@{AhC{Ch@uARqHw@uBXaBIkA_@iCWm@yEuFwEqHaBmBiDkBaEo@wCyDqDOfAgGCq@o@eCJ{B_@sDHoCn@{EUqGdAsEp@{FK{Ao@}AAk@Lm@vC{FbAm@Z@dKlIdCfCdEbBh@l@X?~AqAk@mCGyCNuIlAgIVuDOsN^sHg@eJ@eDhCcU|BmGb@mCM_B}AsEGcAR{@bCwCf@aDCeCa@qCV_Ak@uCV}KxEyK`@eBvEyZrE}a@jAcIvH_@rBs@tTmAlCXzY|HfDpBvSxPd[n]xCpBtEdB`WjEdKJbAe@d@{ACo@{@qCE_APoD^{@hEqA|CW|Ag@bHyDzH}H`DzJbBlILjD\\bBvAzCrBfBpBnEpBsB?gGq@aKbANrApB|FfE|G`CpAz@^l@Jz@UvDD~@Rl@f@`@hFp@bCBbNyC`CF^t@pE`SxBlFpBfInAxHXn@l@h@n@L~GDdCm@p@HfE~DvAvB~BpBrAzB]fJDjHY`EtAtPY~@oBvAi@xAB|O}@nJD`ESt@oBxBa@`A\\vDtBzIbA~GdCvKfA`OC`Cy@zEe@hRa@jFAdI_AtLX~AlA~@fArBRpIqAnLg@dBYIW\\MtBwAdEeAxFgBpDiAzDItAlA|EFjCsA`G}AtJ{AhF_@f@sAj@u@hBkBzNsApGg@tAmOjY_AvNLhGGnBkF~Sg@z@`CrIf@ZI`AwAzH_EtMO`AJnFsBrIyBlOqC|KYJFd@W|@_BvDqHrNyBdDcBfBq]lUgBf@mHRmCh@}HjEoNfMgDjFoVhXwClCuDlGkF|D_BVwZf@aSKeBk@}BkCsLqD}CgBa@y@WqK\\kC`AwCJyAGiAk@}AmBsAoGs@{@HuFbIYASk@qCxEKDM]',
    heights: '{lI[QCQQGI@?GKMUc@UV]Ge@]_@q@uAsAi@KH]aAk@o@[U{AcCwBo@`ATq@d@t@u@_AUcBuDqCiAq@cA_B{Ak@SDl@t@qBwEkEkE_E_D{CoDuDqDiD_D_DyDwDwDaEoEiEmE{DiB?VNg@mAQm@}Ac@fD`D|BzC~C|Cj@IvCdFrFhFhFpFhEAwAmAiAmAuAyAaBuBwA_AaBoCwCsCqC}ADdB`BzB|CxCtCtCjCdARRTXh@GS[e@_@]Aj@dAdAfAjAdAdAfAdAbAfAdAbAbAp@f@^\\\\\\^^^^Ho@qAgBgBaAYIGIDl@fBzCdDbD~BVc@]`@z@TUcBgCqC}@A?GAlBlCnClCtCpCdBh@X\\RZl@l@VNHX_A}DuCG\\JHXlAbAn@r@^fAl@}@s@ZrA`Bt@U[b@bBn@t@`Bb@UZt@jBpBn@JDFJJJHLLLPPHJJLLFKc@Gx@d@HTHCDHFDHHNNNLNNHFDFLNHHPLJFDFNHDD?AJNNFBB?E@\\PNPH?GMBJPHFPPDVR',
  },
  {
    id: 'thunersee',
    name: 'Lake Thun',
    about: 'Once around the lake of your race',
    km: 49.244,
    places: [[2, 'Thun'], [6.5, 'Oberhofen'], [10, 'Gunten'], [13.1, 'Merligen'], [24.5, 'Interlaken'], [28.5, 'Därligen'], [32.5, 'Leissigen'], [38, 'Faulensee'], [40.6, 'Spiez'], [44.5, 'Einigen']],
    climbs: [[15.1, 16.1, 'Beatenbucht'], [38.7, 40.4, 'Spiez']],
    line: '_|g|Guwpm@kIi@a@So@n@_JnCkRrBwHdBqHv@kCaBk@aA{CQoAa@mDeE}@i@uAMkEd@e@KsFkIa@sBmBUyA_CcDa@DgET_A`EwFh@i@|B_A~B}BzDqGp@i@rDq@`EwAbJaAdT_Q`BiD~AiIbAeDhA}B`@GG_@bGmMtDcLpCmDdC{GzAoBtE_DxDuDnHeCvA}@h@iAlAoH`B_ExDeEdDyEvCeJ`AeBnAyAjEyC~@wAt@_Cb@kCJ_DKuFDqG\\eCfAcBpEyAjDiF~BcMl@oHRsF^aCv@aBpC}C~CqFpC}FhDqJbQgQrIaEjNyJdAmAp@aC~@uL^{BnC_HnE}IJeBIsGzGkVf@aDP}Fy@sEH{BrCcGt@yCtDaWT{K~BmMpBeFX_HdDgKh@gDz@{CVkJl@oCh@uEz@_CbH_LpDkHjE{GxEiGtG{K~AqDpA}Ej@iAzIkHbF}A~CIfFwDlBcFd@wBViCBeClDaHpBaAxHg@jA@vBbAx@DbOeGnA}BnD_EtBcDzBgBb@Mz@Px@hB^XfFoBX{@j@wFTu@zB}Cj@uDz@mCD_Ag@mCCmB^oCtAaGp@oKx@gBIk@_D{GiByFqBgJSuBgAmDVuCHaEt@sGDgEYkETqA^aJk@_FF{Os@uEiAiP{@cHFcHNqBGyAQuAiBmEQ_A?gBr@{Bc@uEi@sAoCqAk@aAsAkKaFoPi@yCm@aBq@_AKaAh@mEfBuBJeJfBkGdAuAn@oCpAyAt@_BtCwBrA}A\\{BC{Bx@iCDcFr@u@hAW^q@BmCf@kCRwFc@}K|@gIKiFVuBjAmBrEaDv@}@xBqE~@yCT{AMeEyB_T@wC^aEMQm@Bc@g@_@}B]mQNmZoA}b@aH_\\kO_^Ko@bHwVjGr@bGRNVPQn@^nNbBdD_AlAjE`H~PlFjIzDhH`OfQpAbCLt@`@Vp@tA`GxR|E|K`BrFzLz[lAzBrD`FfElJtCpDx@~Az@fDXtDErAtClC~@rC^fIrAfLBhA]|EmAdF{BdF_EdHqAtDiB~HaBbCuAnDa@nB_AdCuAzKRtCvA`I|GnMjBlJnBjFfBnItDrJfBrLnAvCfDlFnB`HX|FvAvPzCvZv@zDhDvK|@|EPhC`@TlAhF@dA}A|MeB`KMfEXbFpBnJCf@][u@EOHAZ~A|EXpCRpHa@dEiAzEsDzKgA~Mq@dFo@jCmBvDoKtPeDrLs@pAuElFeFrOk@xDwB|WcChLk@pSFhJOzAwBpFwAlH}@vB}ArAcC`@cBz@mA`Bi@|Ai@bE@dAXfDx@xDGtAuArEsCfNoDzEq@tAsGla@sBrHaBbJiDlMsCtE}@b@uCVw@f@iAlHe@z@aGjGsDtM}B~F_@l@mClA}@|@_A|Ey@lBiFfDgBxBuAdEe@jF[xAuDtImA|F}EhNiHbN{CpDwCtBu@`BUDDn@a@|A{@zGiChHShA?~_@K~Bg@lAuKxLmHpO{@r@{DjAwAhA_b@te@_BdCaCtFw@fAkBxAwFzB}AhBqKxQqQva@gFfJu\\fbAcOfXqArAsBfGkAdCiD`H{AdB{B|@qCb@{C_@sE}B}OiNcCoAsCo@iNw@iY@c`@}A',
    heights: '}|ID?MKZMG?ACE@NJFFXp@c@_@Bo@c@ZK[Tb@ECLKMRHWg@k@m@c@GDNn@v@n@THASBNDIq@w@CX^TJRBK?Ea@_AiAm@VdBvAXAKBF?C@@CB?A?BGe@Gh@HA?CCKQe@i@Vl@`@RA?BCC@?ADCMFFAACD@?CKY[BVRNFAa@y@e@Yn@x@b@B?C@BA???c@kAuBiCuBmBqBmBcBkAw@I@?IW[YUSSSQ@^l@h@l@Le@k@g@a@ENVXTRNNPPLVZdAlBzBzBtBvB`CxB`A@E?BEYYJ@g@f@XSSSEMUQQKG@CGICBIK@@AFHVr@v@JQCAAFF@B@@H@@FDFBk@iAEpAn@YYTNJF@GOMOMOa@gAu@M`@z@~@x@FI?j@JCAa@{@}@QhArAPq@e@ISUSCNd@j@PS_AcAi@IFEm@[p@^EAe@a@D?CHt@|AfBj@BP`@a@UJ?I@f@IELo@MHHJBA??MWMKSIPVNF[m@mAm@vBbBLAE?B@CKKUA\\X@aAuB{B_CeAYMIAQuAcB}AcBgB_By@Mb@x@~@nAhAMk@cAkB{Ai@GHNJFHPRSm@Jr@x@r@t@t@t@v@t@t@x@z@n@l@n@n@f@\\VJHFJLJFDDDLPRXTRRLRXVHHH?DDEE??D@AA@CBBE??ECA@A',
  },
  {
    id: 'scheidegg',
    name: 'Grosse Scheidegg',
    about: 'Steep, and without cars at the top',
    km: 17.470,
    places: [[0, 'Meiringen'], [4.5, 'Zwirgi'], [7.4, 'Kaltenbrunnen'], [10.1, 'Rosenlaui'], [12.2, 'Schwarzwaldalp'], [17.4, 'Grosse Scheidegg']],
    climbs: [[1.5, 8.3, 'Kaltenbrunnen'], [12.2, 17.4, 'Grosse Scheidegg']],
    line: '}he|Gca~p@]gAl@oBYk@`BuBx@gE^]p@ApAkC\\?rLbFzCb@n@bArAyA`IoBnG}ErBoDnBtCZ~@VbDStBJjA}AjFqBrEDr@XClC{D~@w@FXc@`ABRnATb@d@@bBc@|ARTf@m@f@kChBkCF}@\\y@rFiBz@uADd@kAvDu@`F?lDJ\\\\Hx@w@`AcClC_BhAeDtBKzBqA|@oBt@oDvC}E^wB[fGg@jCGzFgBlO_ApBmB~B_CpGcBnBFx@n@n@Zx@N]c@oARQV\\\\dD@|COjEULsAQi@Z]p@?hA^x@rCnAb@ErBw@`@g@R_AZUfCAlArAV@DQYcAh@}@@lAz@j@fAtCv@`ArAz@NOAg@UoAy@aBHq@nAfAp@tA^VhF|BpAT|EhC`HIA_@kB_AESLMbA^|ArAfDxAj@t@v@^v@DfBa@hB`@h@d@b@hAd@Zf@rBFtBTl@jCzB^rAhBlAdAnBPDHQSy@F[|@v@dCh@t@t@x@jB`DhA|D~DlBzCVIa@e@LYbCvCjBhAhA|GbD`DNxBa@zB|DjHtDrExMxHpHTlAZxDpFbDxCjA~CdFdJnBbB`Eh@tA|El@nA`@g@tA}Fa@}DNYXB~FbKTnAMrDYzBcCtFUjLPxDrBbL\\`DbAz_@vApPh@jBVbCnCfEr@xBvA\\hCc@t@^Lb@?xL^~Cx@tCnDpFx@`@JjA\\j@tA\\nA`AbAnCjBhDh@lB\\@\\gARBf@hE~@xCr@PtAoAb@\\JvAi@lDlCrGRhEzAvBbCHfEfAdBrAKxBkA~B}D`Ck@bAu@lEWtEvAdF\\BbDeAb@?VZBdAgAjD@d@`AlAdCJr@t@Hr@YnCx@hFnAdBV|@PhAKtBZDt@}AbABZ`@dCpIlC`C|@Xn@UpA}AFg@]{B^Ch@vCYjC@xBOjBVb@PEd@wAnAcB`@iAVoBMoB\\OThCRjMw@~Eq@pAB`@T?vAyAfAi@vB]|AJfCv@Tx@U|ABp@r@~@|@^pAcA|BwC',
    heights: 'wtJQY{@q@Vj@`@Sq@{@iAwAmAaAiDgFwF}FoF_FaFqDcEgF{DiD{EeGiF{DsF}GsG_GuF{E}EmFsFqFiFgFkFmFmDiCmDkEgEyCwBqCcE_FiFiFyEkEiEiEkEiEyDyCiDmEyD{BaBsBqCoDaDqCaDgD}DqEgE{CcBaA_@KGQYc@g@g@WWe@m@o@o@q@q@m@s@mAsCcEcE_E{CkCuCgDsDsD{CoAg@YKYg@w@_BmBcBoAsBuEsHeIyGgFeFqFyFaGwFqFiEmAMqBqEcFeEcDcEuEwEqE_FsEyDwDaEyDgDoDcEqEmEoDkCoD_EmD_D{CsDgEwDgDeEqEkEmE{DgB',
  },
  {
    id: 'klausen',
    name: 'Klausenpass',
    about: 'Two climbs with a flat valley between',
    km: 22.516,
    places: [[0, 'Linthal'], [12.5, 'Urnerboden'], [22.5, 'Klausenpass']],
    climbs: [[0.6, 9.6, 'Urnerboden'], [14.6, 22.4, 'Klausenpass']],
    line: 'yfk}Gkn|u@r@_B~CzDhAfD~AxAwE`K[nBZlBlFtIfAhFAv@k@l@e@Mk@mAi@CGz@fA`C|EhFxJ|DxBvEhBJnArA~Af@jC`DpBdEhBlB~BbApBRpAIrCw@vAFfBxAdB~C?^Y@}@kCiA}@}@AsB{@kEUOXHTbA?lA\\rArBtA?d@T|AbCBpAu@`@}FyAuFo@o@NOd@P~@tAp@xBlBtE~@dAdApACf@PT~@KnAU`Ae@Vg@]k@cCc@k@eASsA^}CEmAeAkAEaAw@qDaAqDqCsC{A}@eAeB}@wAQ{C_Co@kAW@M^Rn@tCrDtInIrDvGxApExG~EpCnFRnCv@`CAb@OL]QqA{DqD}E_FwAcHoDqCwDYNfBvEjG|IvAdD~AlGdAbAh@hARhBItBHdDj@dE`@Hl@e@f@Z`FhPjE~F^dAX`C~AdB`@fAHvCi@hEEhCf@zFSbBy@nCErFq@vCAv@xDrMbCbM^rEGxJJbBf@zCb@lFdA~CNzJfBnL~@pBrDzCjAzAhAzBfAxDh@nGSxOf@tFn@bCdRh_@`PhWf_@xgBhCtTnItLpKr\\dH|GbAtAzAbGl@hF\\pA`Rza@jAnApEv@`ItDOj@kBU}Bj@aAQKj@`C`@dEvCtBPhEfCbAhBhEbEjAvCvCzChApFl@ThB]RZG\\wBlB_CFs@g@yA_D}Fe@uAyAMRFZpAfBdBjAv@NDd@eA[_CIyBgBSLH^|BbC`DbBtA`BpAa@v@H`AxAbEz@xAbBtE`DzDl@hF_@|D}Ct@aB\\WbG~@\\\\@b@U`@sB^mAvAgDr@{ElE_B^kEN_D[oBh@G\\NVbBWjBl@Oh@{@c@u@^Id@HhER^ZQSwBLs@b@EfAp@NpMKl@}@~Au@NsA{Aa@mB]Pd@pAPvBlAtFpHbV~AbDJn@]T_BqB_EiBqDkF[FBd@x@lAnBtGrFtHtF~JnCdDlD~C^hAfAbI',
    heights: 'ixKWg@c@@Yq@}@}AqC}B_CaD_D}CcDaDcDaD}C{C}C{C}C}CeCiCcD{CkC{CeDkCcCiCaCkCgDmDoDcDuBeBcCmCmCkCkCkCkCmCsByBuCwCuCuCuCsCsCwCoCeCyCaD}CeDgDuCuCcD_DaD_D}CgDeEoCwB}@cCeDcDcD_DuCoCiCwCiDgDwBy@m@o@o@o@o@o@o@o@a@YUUSSEVd@Bg@aAmAwAuAgA_Au@a@KJNAIGGGGGGMOMi@mByByBsAERK[c@g@e@g@kAiB{BiCmCmCkCkCiC{BqCgCyCiDkDiDiDiDkDkD_DoCaDiDmD{CiCsCqCyCsCgDmDmDwBoAmAyAuCiDkD}CaCaC_DkDaD_DeDaDmCiCyCeCkBeC_DuCwBwBaDgDcDcD}C_CcCkC_CaCiCmCmCiCgCgCiCeBW',
  },
  {
    id: 'grimsel',
    name: 'Grimselpass',
    about: '1,540 m up, past three dams',
    km: 26.760,
    places: [[0, 'Innertkirchen'], [9, 'Guttannen'], [14.9, 'Handegg'], [18.8, 'Räterichsboden'], [26.7, 'Grimselpass']],
    climbs: [[1.6, 26.76, 'Grimselpass']],
    line: 'qz`|Gm`fq@M]kF~CcCuIfBqAnHoA`UmSxAiBdEoHzJkNtCoHxB_ChBm@fHMrBfAjALvB_@tBqArHkJjE{A\\m@z@iDn@q@h@MpAEhAXp@fATlB^fAbAp@nCKzBsCnBqAd@oA`AaMbBoGlK{GbDwClDiEhBiAhCiEt@yEpB_E~NcI|AgCdBeEtAyHnCcIdBeDdD}BTe@p@eDhBoEr@mCZoBPeFrBwHxAgBdBw@l@AZ|@k@bE@h@`@f@d@QLi@?uDXwAt@kArDqDxAyBnE}Pn@wE`@S\\RfCbKl@T`@q@LqBj@kBjA{C`A{AfCmBrBObBm@PeBy@_FFeB~D{HzBsGhAeHDcBSsGReA`AoBvAyB|AoA|@WtDE~AgAlBkFUoBHeDa@Y`@Xd@{@ZnBZd@rOaUzCmB~EiAp@i@l@qAh@}Fp@oBnEsGfDgGnFwEhFqIpBq@fHb@dSgA`Bq@rCkDlAu@pAQjD\\pAEfEiBjDWrDiAtG_@|ADnCx@xCWlEVnEQdBl@tCbC`AVlAAzAg@jBaBlGsK|A_AjEq@xBDlDv@tGtCfIYdHbCdBXr@O|@_BXwCAwCZe@X\\PzDvAtDDdAg@zBJ^ZBPq@B{Dm@wGN_A\\k@|EkAx@aApA}CrAs@bBLbEhCjAFtAYvYgUfBoBv@qCFmC{@uKk@kBs@y@iAYiB`@kBlAeArA_@SFm@rAy@xGeGfg@{VfAqAx@oBxAkKf@u@lDsCrA_@v@`@`@fAp@zFjAvChD`CtA?jAs@nEeFpDk@nBgAhBe@NYEe@[KyBdBmCj@q@Io@k@sAgDqCs@Oc@Hu@f@UjAlAjCTn@f@v@nBl@C~@_DjBaBv@sAvAoEV_ElCiDrAeDrC}EdAIrBlAt@@~AyBbC}AvBgCj@W`CE`Bm@fDJzE|@jGw@f@a@pA}BpC{An@q@vCsHvCkEv@i@|@DnA|@v@Nz@]bCwCdAYfADrC`A|@n@f@bATxCRLTMDc@o@oFi@qB}@}AqEuC{AC_Cl@S[Po@`CMfI}A~HBbF`ArCzAhAbBxBbI`BjChDlIhEvIj@dC`@vDHtAGfCVh@ZOB_@SiDAaLMuD]oAqA}ByAkK_AcEHm@f@HvBbHjBjEp@h@hC`@r@dARnB@pK\\p@Zi@BwEtAiH@mCa@oByFeLDw@ZCfAhBfAp@bDZpDpAbCI`ATtBpDt@j@fASl@XHQQaA',
    heights: 'ggKJKXMW[]S]g@e@e@e@g@g@m@m@s@yA_CkCyB_Ac@u@oCaEyD}D{DgDiC{@FHEEMu@iByCiDgDgDkDsDqD}CoCoCmCkCaCkAOOW_@{@gByB}BqCqDiD{C_DaDwCsCgCkCkD{D{Dw@cBiEeEuDkD_DaBSCCEWMYc@a@{@aAoB}CqCuAC~@NyAeCkCmCaCuBgB{AqAkByB_CcC_CaCmBs@iAqCmDkC{@Ma@yBaDuCuCyDqFaEqBg@{@wAwAmAuBqC_DaCqCaDuAoBcDcDaDaDaDwCuBwAiAq@UQSi@gB}CeDcD_DoCoDuEmFsFqFoFqFqFwFiFoAeAmDsDyDwDoDkDiDsD{DoDuBgC}C{CaCkC}D}DuDwD}Cq@AAEACCCCCCCEi@sCkDaDqDyDuDsDaEiDeD{DiDeD}BkBkCmBODA@UwBcDcDcDcDaDiCyBqCaDeDqDuD{CiCcDkDmDsDgDcCsCaDaD_DkC{BiCyCaDgDmCy@',
  },
  {
    id: 'zurichsee',
    name: 'Lake Zürich',
    about: 'Two flat hours',
    km: 65.967,
    places: [[0, 'Zürich'], [6.5, 'Küsnacht'], [15, 'Meilen'], [21.9, 'Stäfa'], [30.2, 'Rapperswil'], [34.6, 'Pfäffikon'], [45.5, 'Wädenswil'], [51, 'Horgen'], [55.4, 'Thalwil']],
    climbs: [],
    line: 'gkb`Hy`ds@gBxAoEjF@\\NJtEoBpBSbDuCj`@yRbe@}ZzAiBpB_F|AcKfA{DpGqK|LqM`IcHfOkQnBiBhGiCpUaBtKoEtIkBvHqHxA{@xHgBzL{GxI{@pCeAvLcKtD{FbGkDhVcGjWqEdIgEpSmRvRaYtBeCpA{@rI}CxC_BhEqClLsJnB{CdEyLnG{IhCqAfD[|EhAxBEvBw@hByAhH_I`QeW|DiExCqErI_IzEmDbEgE`EiChGwJ~FeGtDwBtAyAbCsDpFyMvJg\\hEaJzEwNlGiNp@mEVkNhBoRb@cCtAgCrFwCv@aAnBiELiFj@mEFuBIaDg@iE@wE[mKT{DxBkGlGkHh@eAl@_CzAuM~@aEv@qHDcBs@kMPmDZqApEuJv@kCbKum@bByGzCmIp@yE`@iGdAgGpLo`@nEeR~DcLjA}BhGmCbDoDv@wCh@}Hv@_EpJgRdNeq@^eDf@_LbBkJh@cApAeArMwCtCuApAgAzB{CnDsIvDiGnD}W|@eKzAqVdEyQxG{LpGgWbAsKJmEg@uEiB}Ji@qGDqCx@mIDsBCyP{@q_@^cPpAoRLuEqAew@q@_J}@wGgE{QeAaHe@aHMoQ]kEq@sCqJeToAuD[aE|@sXGeE{DqYw@mL?eGToHZsF\\eCdEgRdBcSj@aE`AqEpD{LfBuIt@wBfAmA~Ay@dF_BdGqAvGS|RwFdBz@vGdGlDs@h@LzAbOlE`Lxf@po@vUzc@rX~Uh^f^dDvBdKnA`@VP~ITvChAxi@Qh@RVXvNoAbRqAtWqAxKoIbh@_@dE?fBQPF\\u@~EyAtEgEnIqArDc@lDS`Hp@hLlBrNl@hSf@~DlCvMVnJfC|PAnE{@dLFvBx@~BfIhMvC~HdA|FtAjUd@nChBdFTpA@rA]hEuChZq@fEqAnEiAfC{HjKqBnB}FrC{@t@_EfGmE~Iq@b@_BX{@n@}EnGaE`EeCnFmEhCyBlBwIjN{D`EsQha@gPzd@_GjKkAzGoNn]gG|JwCdGuApAa@cByBbAINDrAcAl@?l@QTuE|BmB~BeD~GiAtH[`AsB~C_Qt\\yCvHsBzHwBdE{A`A{PpD_Bp@{FnGyBbEiHhU_DjMm@nFmC`l@]`EqCbOiSxx@iB|QcEzZm@zBeFxMgAdE_A~FqBlQ?`AUVJ\\s@rD}GzRgAfFgBdGcIrU_CjNq@pGoB|Fq@dFeAjCm@t@a@~Hg@lDgEbJmFzGuBfDiAfAcD~AwEnAmEc@y@RwJvHsIzJ_PtJ}FlBwFfAgBF{F[oBNeAd@{DbDuEzBsI`OaLxCkIbH_J|DuIbF{SlR{J~G_FtFuLjQsEjDuCbEcHlGmDtE{BhBgBx@_KpBcKdBiFd@}@^iBhCs@h@iMbEuTtEgBrAeIrKwJhGkC`AwHzAkS|IiJpCoIhDcS|McF|FoLpQeCrC_DlByX|KeDhBmFhD?dAgAbCoEtDi@CsHxBq[dEYOsBNwH_@sDcBcAMsDlAsCZoDSsEb@iDCuB^}AiMuKbAsE~@@cEMwA[]aKiWuCiIo@cFe@aBw@eIJuAhAkATiA_AaCYAg@l@',
    heights: 'i~FFD?KFB@BBAA?EMMECCC@VRF?CAA??CC@CB?E??@?A?@C@?????@A@???@AKQSGJN@SQM@?@@BDDACECNLA?EQUKR\\LK_@a@Y@z@`AHA@?A?BA??BB?AA?@A??EADB?@?????A??@ACB@?CIB@?F[]RVL?EGGKUCX\\BCAA??AECHBA@@BAUSABA?NNJ@?C?@CAAEWBXDA@AIKMDRH@@??@?A@@?@E@B?E?AA@?AE@DBD@IKIC@DFDBAA@CMEBB@@@@AGE@B@G@JA[e@a@c@]WCd@l@V?i@i@JHSXj@Eg@u@?l@^Ua@VhA`AZCA?M_@IC]WP\\h@T?CGNj@k@[AC^Rg@HH?@Oy@{@IJPJEO[WD?TVWm@ALTTTL@OUO?PFD\\h@f@VDEKAENCQWuAcA@PLVx@l@LCY?p@DOMQFX@D@IKD@CLHm@]HLLLJEBJGOADGZBM{@q@]][NOa@AA?\\lAbAZFFD@MU@RPDACADB@DMYBT@IAH????IQALFCDBAGKEDDBKSICAEFRH@BD@EKEB@BFHF@AKYWEMw@eAk@IIGL`@~@jAd@Ee@YVV\\ZUu@w@q@a@Md@v@lAz@DBB@?????@A@BCC@???A@A@@?@AC@A?B?A@BAAAB@?AA???@??A?CDEY_@O?DFJPJ?@?E@HF?GDFB??A??EYWLP?ABJDMMB^\\gAOLCUe@QLFIOY]UOHC?|AhBN@ABF??ABEGZ[@G',
  },
];
