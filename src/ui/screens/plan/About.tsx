import { Part, Src } from '../../components/Notes';
import { href } from '../../router';

/** The rules the plans follow, and where they come from. */
export function PlanAbout() {
  return (
    <div class="stack notes">
      <h1>How Derny plans</h1>
      <Part title="Weeks">
        <li>Start at your last 4 weeks, then +10% a week. Every 4th week 60%.</li>
        <li>
          Ironman finishers trained <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC5447032">13</Src> to <Src to="https://pubmed.ncbi.nlm.nih.gov/24198578/">14 h a week</Src>.
        </li>
      </Part>
      <Part title="Easy and hard">
        <li>
          80 to 90% easy. More easy time went with <Src to="https://pubmed.ncbi.nlm.nih.gov/23921084/">faster Ironman times</Src>.
        </li>
        <li>
          Splitting the rest: <Src to="https://doi.org/10.1007/s40279-024-02149-3">no clear winner in 13 studies</Src>.
        </li>
      </Part>
      <Part title="Workouts">
        <li>10 min warm-up, 2 short efforts before threshold or harder, one main part, then easy.</li>
        <li>Threshold grows from 3 x 6 min at 100% to 3 x 20 min at 94%. More minutes, not more watts.</li>
        <li>
          <Src to="https://pubmed.ncbi.nlm.nih.gov/21812820/">4 x 8 min</Src> beat shorter and longer intervals in trained cyclists. Very hard ones last <Src to="https://doi.org/10.1186/s13102-026-01766-x">2 min or more</Src>.
        </li>
        <li>
          Threshold gains in <Src to="https://doi.org/10.7717/peerj.21806">13 studies</Src>: 3% from training below it, 7% at it, 12% above it.
        </li>
        <li>Order: tempo and sweet spot, threshold and VO2 max, race effort.</li>
      </Part>
      <Part title="Adjusting">
        <li>Too hard: same step again. Too easy: one step skipped.</li>
        <li>Not finished: one step easier. If it felt no harder than planned, the same step again.</li>
        <li>2 signs of tiredness (heart rate, effort, HRV): an easy day.</li>
        <li>
          <Src to="https://doi.org/10.1249/MSS.0000000000002968">30 runners</Src> over 10 km: 6.2% faster with an adjusted plan, 2.9% with a fixed one.
        </li>
      </Part>
      <Part title="Best now">
        <li>
          Hard needs a day between: recovery takes <Src to="https://doi.org/10.1007/s40279-013-0083-4">24 to 48 h after threshold, 48 h or more after harder</Src>.
        </li>
        <li>
          Little time: 30/15 s intervals. After 10 weeks <Src to="https://doi.org/10.1111/sms.12165">VO2 max +9%</Src>, with long ones +3%, in 16 cyclists.
        </li>
        <li>
          Nothing hard that ends after 10 pm: it <Src to="https://doi.org/10.1007/s40279-018-1015-0">may cost sleep</Src>.
        </li>
        <li>With a plan: what you missed this week, otherwise easy.</li>
      </Part>
      <Part title="Skipping">
        <li>
          Hard ones move, easy ones make room. Fitness lasts <Src to="https://doi.org/10.1519/JSC.0000000000003964">up to 15 weeks with 33 to 66% less time</Src>, if it stays hard.
        </li>
        <li>
          One skipped hardly matters. After a break of 7 days or more, runners were <Src to="https://doi.org/10.3389/fspor.2022.1096124">5 to 8% slower</Src> in the marathon.
        </li>
      </Part>
      <Part title="Roads">
        <li>Watts follow the slope: +10% where it goes up 5%, −60% where it goes down 6%. The normalized power stays what was asked for.</li>
        <li>
          <Src to="https://doi.org/10.1055/s-2006-924209">7 cyclists</Src> were 2.3% faster with 5% more uphill and 5% less downhill, at the same average power and heart rate.
        </li>
        <li>
          Derny stays close to that: the winner of one hilly Ironman stayed <Src to="https://doi.org/10.1519/JSC.0000000000002807">within 7%</Src> of his average.
        </li>
        <li>Time: from your FTP, your weight and your bike, without wind.</li>
        <li>Steps end where their part of the road does. Less intensity takes longer.</li>
      </Part>
      <Part title="Your race’s course">
        <li>Long rides on it, in turns from its start and up to its end. Early on every other one goes elsewhere.</li>
        <li>Sweet spot and threshold end on top of its climbs. Race effort goes from climb to climb.</li>
        <li>
          Thun: the bike course of 2027 on the organiser’s <Src to="https://bit.ly/radstrecke">map for residents</Src>, as of 14 December 2026. It can still change.
        </li>
      </Part>
      <Part title="Cadence">
        <li>
          A range around your own. <Src to="https://doi.org/10.1123/ijspp.2016-0574">7 studies</Src>: no strong evidence for a prescribed low cadence.
        </li>
      </Part>
      <Part title="Running">
        <li>
          Long run: +10% at most in 30 days. Bigger jumps, <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110">more injuries</Src> among 5,205 runners.
        </li>
      </Part>
      <Part title="Taper">
        <li>
          Last 1 to 3 weeks: <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC10171681/">half the hours, same sharpness</Src>.
        </li>
      </Part>
      <Part title="Strength">
        <li>
          A leg day counts as a hard day. <Src to="https://doi.org/10.1007/s40279-021-01456-3">Upper body</Src> has no load.
        </li>
        <li>
          Sore legs last <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC11199296/">2 days</Src>, or <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC5845014/">1</Src> once you are used to it.
        </li>
        <li>
          Same day: <Src to="https://doi.org/10.3389/fphys.2023.1072679">any order</Src>, but intervals first. Best with a <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC8891239/">3 h gap</Src>.
        </li>
        <li>
          2 leg days a week <Src to="https://doi.org/10.1111/sms.70377">build strength</Src>, 1 keeps it, none in the last 10 days: it <Src to="https://doi.org/10.3390/sports9010001">lasts for weeks</Src>.
        </li>
      </Part>
      <Part title="Limits">
        <li>Runs, swims and leg days count as long and as hard as you say.</li>
        <li>Pain or worries? Skip it, and see a doctor.</li>
      </Part>
      <p class="small soft">
        <a href={href('/plan')}>Plan</a>
      </p>
    </div>
  );
}
