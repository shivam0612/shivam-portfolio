import { PageHero } from '../components/common/PageHero';
import { StatusBadge } from '../components/common/StatusBadge';
import { Stagger, StaggerItem } from '../components/animations/Reveal';
import { ProjectCard } from '../components/projects/ProjectCard';
import { projects } from '../data/projects';
import { useSeo } from '../lib/seo';

const legend = [
  ['Concept', 'An idea with a plan. Nothing has been built or verified yet.'],
  ['In Progress', 'Being built. Partial, clearly described implementation exists.'],
  ['Completed', 'Built and working.'],
] as const;

export default function Projects() {
  useSeo({
    title: 'Projects',
    path: '/projects',
    description:
      'An AWS-hosted portfolio with deployment automation, a Next.js portfolio (Portfolio 1.0), plus project concepts in supply chain and operations technology.',
  });
  return (
    <>
      <PageHero title="Projects">
        <p>
          Two completed projects, an AWS deployment and my first Next.js portfolio, plus concepts
          that explore how operational information could be presented and managed. Each one is
          labelled with its real status.
        </p>
      </PageHero>
      <section className="section section--tight">
        <div className="container">
          <dl className="legend">
            {legend.map(([status, text]) => (
              <div key={status}>
                <dt>
                  <StatusBadge status={status} />
                </dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <aside className="panel projects__update-note" role="note">
            <h2>More projects are being updated</h2>
            <p>
              I am refining additional projects from my GitHub repositories, improving their
              documentation, and preparing screenshots. They will be added here as each project
              is ready.
            </p>
          </aside>
          <Stagger className="project-grid project-grid--two">
            {projects.map((p) => (
              <StaggerItem key={p.slug}>
                <ProjectCard project={p} />
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>
    </>
  );
}
