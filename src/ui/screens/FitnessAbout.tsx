import type { ComponentChildren } from 'preact';
import { href } from '../router';

const Src = ({ to, children }: { to: string; children: string }) => (
  <a href={to} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

const Part = ({ title, children }: { title: string; children: ComponentChildren }) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
);

/** How the fitness is estimated and races are predicted, and how far to trust it. */
export function FitnessAbout() {
  return (
    <div class="stack prose">
      <div>
        <h1>How Derny works out your fitness</h1>
        <p class="soft">It doesn’t wait for a test. Every ride with a heart rate, or with your answer to “How hard was it?”, says a little about how fit you are.</p>
      </div>
      <Part title="What FTP means here">
        <p>
          The power you can just about hold without getting slower and slower. It is often called the power for an hour, but when cyclists were <Src to="https://doi.org/10.1016/j.jsams.2022.06.007">asked to hold it as long as they could</Src>, hobby riders lasted about 35 minutes and professionals 51. Derny reckons with 40.
        </p>
      </Part>
      <Part title="Your heart rate">
        <p>
          The fitter you are, the slower your heart beats at the same watts. In trained cyclists, the power at 90% of the maximum heart rate <Src to="https://doi.org/10.1136/bjsm.2009.061325">went closely with their time over 40 km</Src>. So Derny takes the steady parts of a ride, compares watts and beats, and moves your FTP a little if they don’t fit. One ride never moves it by much, because three or four beats more or less from one day to the next <Src to="https://doi.org/10.1249/MSS.0000000000002968">are normal</Src>.
        </p>
      </Part>
      <Part title="How hard it felt">
        <p>
          Derny knows how hard a ride should feel for somebody with your FTP. If it keeps feeling harder, your FTP is lower than thought, and the other way round. It also learns whether you tend to give high or low marks. And it uses your answer as a safeguard: after hard weeks the heart beats slower too, while everything <Src to="https://doi.org/10.1123/ijspp.2015-0119">feels harder</Src>. That is tiredness, not fitness, so then your heart rate doesn’t count.
        </p>
      </Part>
      <Part title="Tests and best efforts">
        <p>
          A ramp test counts more than any normal ride. If you hold more power than your FTP promised, that counts as proof. After ten days without riding Derny lets the number sink slowly.
        </p>
      </Part>
      <Part title="What happens with it">
        <p>
          All workouts, zones and plans are built on your FTP, so they follow. It moves by 3% up or 4% down at most per ride. Every change is explained on the page of the ride, and you can take it back there or switch it off in the <a href={href('/settings')}>settings</a>. Tried on hundreds of made-up riders with good and bad days, an FTP that was guessed 15% wrong ended up about 3% off after twelve weeks. Real riders are messier than that.
        </p>
      </Part>
      <Part title="Endurance">
        <p>
          Beyond an hour power falls a little with every hour, and faster for those who never ride for long. In cyclists, a heart rate that climbs at the same power goes along with <Src to="https://doi.org/10.1007/s00421-025-05815-0">losing power over hours</Src>. Derny judges your endurance by your longest rides and your hours a week.
        </p>
      </Part>
      <Part title="Races">
        <p>
          The ride is worked out from air, tyres and gravity with a <Src to="https://doi.org/10.1123/jab.14.3.276">model that matches measured power</Src>. The drag of your position is the biggest unknown: from hands on the hoods to a time trial position it falls by <Src to="https://doi.org/10.1007/s12283-025-00495-7">up to a third</Src>. Runs are scaled from your 10 km time, with extra time for tired legs. For a full marathon the usual formula is <Src to="https://doi.org/10.1186/s13102-016-0052-y">too fast for many hobby runners</Src>, so Derny adds some there too.
        </p>
        <p>
          For an Ironman the result fits a <Src to="https://doi.org/10.2147/OAJSM.S23229">formula from 126 hobby triathletes</Src>. That formula was still off by almost an hour for one in three of them, so take any prediction as a good guess.
        </p>
      </Part>
      <Part title="How fast you get better">
        <p>
          Nobody can tell you exactly. Derny reckons that regular training adds up to a quarter to the FTP of somebody who starts at 2 W per kilo and only a few percent at more than 4, most of it in the first months. Over <Src to="https://doi.org/10.7717/peerj.21806">13 studies</Src>, a block of training moved the threshold by 3 to 12%, depending on how hard it was, and people differ even more. That is why you always see a range.
        </p>
      </Part>
      <p>
        <a href={href('/fitness')}>Back to your fitness</a>
      </p>
    </div>
  );
}
