import React from 'react';
import styles from './overview.module.css';

export default function OverviewLoading() {
  return (
    <div className={styles.overview} aria-busy="true" aria-label="Loading overview">
      <div className="h-11 w-[380px] max-w-full border-2 border-border bg-muted/60 mb-2 motion-safe:animate-pulse" />
      <div className="h-5 w-[520px] max-w-full border-2 border-border bg-muted/40 mb-6 motion-safe:animate-pulse" />
      <div className={styles.bento}>
        <div className={`${styles.box} ${styles.c7} min-h-[260px] bg-muted/30 motion-safe:animate-pulse`} />
        <div className={`${styles.box} ${styles.c5} min-h-[260px] bg-muted/30 motion-safe:animate-pulse`} />
        <div className={`${styles.box} ${styles.c12} min-h-[180px] bg-muted/30 motion-safe:animate-pulse`} />
        <div className={`${styles.box} ${styles.c5} min-h-[160px] bg-muted/30 motion-safe:animate-pulse`} />
        <div className={`${styles.box} ${styles.c7} min-h-[160px] bg-muted/30 motion-safe:animate-pulse`} />
      </div>
    </div>
  );
}
