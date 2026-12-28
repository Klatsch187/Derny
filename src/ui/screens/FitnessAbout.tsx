import { Part, Src } from '../components/Notes';
import { href } from '../router';

/** How the fitness is estimated and races are predicted, and how far to trust it. */
export function FitnessAbout() {
  return (
    <div class="stack notes">
      <h1>How Derny finds your fitness</h1>
      <Part title="FTP">
        <li>
          What you can hold for about 40 min. <Src to="https://doi.org/10.1016/j.jsams.2022.06.007">Measured</Src>: 35 min for hobby riders, 51 for professionals.
        </li>
        <li>+3% or −4% per ride at most. Undo it on the ride’s page.</li>
        <li>With simulated riders, a guess that was 15% wrong was 3% off after 12 weeks.</li>
      </Part>
      <Part title="Heart rate">
        <li>
          Fewer beats at the same watts: fitter. Power at 90% of the maximum <Src to="https://doi.org/10.1136/bjsm.2009.061325">goes with your 40 km time</Src>.
        </li>
        <li>
          3 to 4 beats more or less from day to day <Src to="https://doi.org/10.1249/MSS.0000000000002968">are normal</Src>.
        </li>
        <li>Too slow to be true, for example a watch that counts your pedal strokes: left out.</li>
      </Part>
      <Part title="Effort">
        <li>Harder than it should be: lower FTP. Easier: higher.</li>
        <li>
          Slow heart and heavy legs: <Src to="https://doi.org/10.1123/ijspp.2015-0119">tired</Src>, so it doesn’t count.
        </li>
      </Part>
      <Part title="Tests">
        <li>A ramp test counts more than a normal ride. The FTP changes at once, but never beyond what the test showed.</li>
        <li>Best efforts count as proof.</li>
        <li>After 10 days without a ride, the FTP sinks slowly.</li>
      </Part>
      <Part title="Races">
        <li>
          Ride: <Src to="https://doi.org/10.1123/jab.14.3.276">air, tyres and gravity</Src>. A time trial position has up to <Src to="https://doi.org/10.1007/s12283-025-00495-7">a third less drag</Src>.
        </li>
        <li>
          Run: from your 10 km time, slower on tired legs and <Src to="https://doi.org/10.1186/s13102-016-0052-y">over a marathon</Src>.
        </li>
        <li>
          Ironman: fits a <Src to="https://doi.org/10.2147/OAJSM.S23229">formula from 126 finishers</Src>, which is off by an hour for 1 in 3.
        </li>
      </Part>
      <Part title="Progress">
        <li>
          3 to 12% in <Src to="https://doi.org/10.7717/peerj.21806">13 studies</Src>. Up to 25% from 2 W/kg, a few percent from 4.
        </li>
      </Part>
      <p class="small soft">
        <a href={href('/fitness')}>Fitness</a>
      </p>
    </div>
  );
}
