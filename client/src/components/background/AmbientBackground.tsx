/** Fixed, GPU-cheap backdrop: fine grid plus two slow gradient orbs (no blur filters, transform-only motion). */
export function AmbientBackground() {
  return (
    <div className="ambient" aria-hidden="true">
      <div className="ambient__grid" />
      <div className="ambient__orb ambient__orb--a" />
      <div className="ambient__orb ambient__orb--b" />
      <div className="ambient__floaters">
        <span className="ambient__floater ambient__floater--blue" />
        <span className="ambient__floater ambient__floater--red" />
        <span className="ambient__floater ambient__floater--yellow" />
        <span className="ambient__floater ambient__floater--green" />
        <span className="ambient__floater ambient__floater--ring" />
        <span className="ambient__floater ambient__floater--diamond" />
        <span className="ambient__floater ambient__floater--blue" />
        <span className="ambient__floater ambient__floater--red" />
        <span className="ambient__floater ambient__floater--yellow" />
        <span className="ambient__floater ambient__floater--green" />
        <span className="ambient__floater ambient__floater--ring" />
        <span className="ambient__floater ambient__floater--diamond" />
      </div>
    </div>
  );
}
