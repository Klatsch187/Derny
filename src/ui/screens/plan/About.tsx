import type { ComponentChildren } from 'preact';
import { href } from '../../router';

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

/** The rules the plans follow, and where they come from. */
export function PlanAbout() {
  return (
    <div class="stack prose">
      <div>
        <h1>How Derny plans</h1>
        <p class="soft">A plan is built from rules, not picked from a list. These are the rules and where they come from.</p>
      </div>
      <Part title="How the weeks grow">
        <p>
          The first week is as big as your last ones. From there the hours grow by about a tenth a week, until they reach the time you have or what the goal needs. Every fourth week is lighter, usually about 60% of the one before, so that your body can take in the work. The hours a goal needs come from surveys: hobby athletes who finished an Ironman trained about{' '}
          <Src to="https://pubmed.ncbi.nlm.nih.gov/24198578/">14 hours</Src> or <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC5447032">13 hours a week</Src> on average. For shorter distances they follow common coaching practice.
        </p>
      </Part>
      <Part title="Mostly easy">
        <p>
          In most plans 80 to 90% of the time is easy. In a group preparing for an Ironman, those who spent more time at low intensity <Src to="https://pubmed.ncbi.nlm.nih.gov/23921084/">finished faster</Src>. How the rest is best split is less clear: over all studies it made <Src to="https://air.unimi.it/handle/2434/1140755">no difference</Src>, but hobby athletes gained a little more from a broad mix with tempo, and well-trained ones from easy days and very hard days. That is why Derny recommends “Steady” to most riders and “Easy or hard” to those who already train a lot.
        </p>
      </Part>
      <Part title="Intervals">
        <p>
          Long intervals of four to eight minutes and short ones of 30 seconds with 15 seconds of rest both work. In trained cyclists, <Src to="https://pubmed.ncbi.nlm.nih.gov/21812820/">four times eight minutes</Src> did more than shorter or longer efforts. The sets get longer from week to week, and closer to the event they move towards its effort. Hard days of the same sport stay apart where your week allows it.
        </p>
      </Part>
      <Part title="Cadence">
        <p>
          While the trainer holds the watts, your legs only decide how fast they turn. A <Src to="https://doi.org/10.1123/ijspp.2016-0574">review of seven studies</Src> found no strong evidence that a prescribed low cadence trains better than your own, and most <Src to="https://doi.org/10.1123/ijspp.7.4.375">experienced riders</Src> choose the one that suits them anyway. So Derny gives you a range around the cadence you usually ride. Its lower end matters more: below it the trainer pushes back harder and harder. If your legs are about to stall, it lets go for a moment.
        </p>
      </Part>
      <Part title="Running">
        <p>
          The long run never gets more than a tenth longer than your longest run of the last 30 days. In a study of 5,205 runners, <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110">bigger jumps</Src> came with clearly more injuries. New runners start with walking breaks.
        </p>
      </Part>
      <Part title="Before the event">
        <p>
          In the last one to three weeks the hours come down by about half while a little sharpness stays. That is the taper with the <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC10171681/">best results</Src> across studies.
        </p>
      </Part>
      <Part title="Strength">
        <p>
          Strength training makes runners, cyclists and swimmers <Src to="https://pubmed.ncbi.nlm.nih.gov/28459360/">more economical</Src>. What you do there is up to you; Derny only plans when. A leg day tires the muscles you ride with: cyclists who were new to it had <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC11199296/">sore legs for two days</Src>, well-trained ones who were used to it had{' '}
          <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC5845014/">their sprint power back after one</Src>. So it counts as a hard session. A week has four of those at most, and if yours allows it, nothing hard comes the day after a leg day. Training other muscles <Src to="https://doi.org/10.1007/s40279-021-01456-3">hardly weakens the legs</Src>, so it has no load and goes wherever there is room.
        </p>
        <p>
          Strength and a ride on the same day are fine. For your endurance it makes <Src to="https://doi.org/10.3389/fphys.2023.1072679">no difference</Src> which of them comes first, and with <Src to="https://pmc.ncbi.nlm.nih.gov/articles/PMC8891239/">three hours in between</Src> the ride doesn’t hold back your strength either. Only intervals need fresh legs, so on those days the ride comes first.
        </p>
        <p>
          For cyclists <Src to="https://doi.org/10.1111/sms.70377">two leg days a week</Src> are enough to get stronger, and one keeps what you have. That is why the plan goes down to one in light weeks and in the last weeks before an event, and to none in the last ten days. What you have gained <Src to="https://doi.org/10.3390/sports9010001">lasts for weeks</Src>.
        </p>
      </Part>
      <Part title="What it can’t know">
        <p>
          Swims, runs and leg days are counted by how long and how hard you say they were, which is an estimate. Derny doesn’t see how you slept, whether your knee hurts or how the water felt. If the plan and your body disagree, believe your body: move, ease or leave out what doesn’t fit, and see a doctor if something worries you.
        </p>
      </Part>
      <p>
        <a href={href('/plan')}>Back to the plan</a>
      </p>
    </div>
  );
}
