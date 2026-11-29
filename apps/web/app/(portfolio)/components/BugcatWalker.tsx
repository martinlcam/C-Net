import styles from "./BugcatWalker.module.css"

/** Bugcat pacing back and forth along the bottom line of a title strip. */
export function BugcatWalker() {
  return (
    <div className={`${styles.track} hidden lg:block`} aria-hidden="true">
      {/* biome-ignore lint/performance/noImgElement: an animated gif, which next/image would not optimise */}
      <img src="/images/bugcat-walk.gif" alt="" className={styles.cat} />
    </div>
  )
}
