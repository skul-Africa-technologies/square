'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import Image from 'next/image';
import {
  BookOpen,
  Code2,
  GraduationCap,
  MessageCircle,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import styles from './AuthBackdrop.module.css';

type AuthStyle = CSSProperties & { [key: `--${string}`]: string };

type AvatarConfig = {
  id: 'bot' | 'hood' | 'ponytail' | 'cat';
  src: string;
  width: number;
  height: number;
  size: { min: number; fluid: string; max: number };
  compactSize?: number;
  position: { top?: number; bottom?: number; left?: number; right?: number };
  rotation: number;
  lift: number;
  duration: string;
  delay: string;
  glow: string;
  priority?: boolean;
  hideWhenCompact?: boolean;
};

type DoodleConfig = {
  Icon: LucideIcon;
  size: number;
  top: number;
  left?: number;
  right?: number;
  rotation: number;
  color: string;
  opacity: number;
  hideWhenCompact?: boolean;
};

const DECORATION_CONFIG: { avatars: AvatarConfig[]; doodles: DoodleConfig[] } = {
  avatars: [
    {
      id: 'bot',
      src: '/auth-backdrop/headphone-bot.webp',
      width: 256,
      height: 256,
      size: { min: 105, fluid: '31.79vw', max: 136 },
      compactSize: 88,
      position: { top: 115, left: 24 },
      rotation: -6,
      lift: 8,
      duration: '7s',
      delay: '0s',
      glow: '0 0 16px rgba(182, 255, 59, 0.46)',
      priority: true,
    },
    {
      id: 'hood',
      src: '/auth-backdrop/electric-blue-hood.webp',
      width: 256,
      height: 236,
      size: { min: 95, fluid: '28.72vw', max: 123 },
      compactSize: 80,
      position: { top: 154, right: 36 },
      rotation: 7,
      lift: 9,
      duration: '8.5s',
      delay: '-2s',
      glow: '0 0 16px rgba(56, 192, 255, 0.48)',
      priority: true,
    },
    {
      id: 'ponytail',
      src: '/auth-backdrop/lime-ponytail.webp',
      width: 241,
      height: 256,
      size: { min: 112, fluid: '33.85vw', max: 145 },
      position: { bottom: -8, left: -22 },
      rotation: -4,
      lift: 10,
      duration: '9s',
      delay: '-4s',
      glow: '0 0 16px rgba(182, 255, 59, 0.42)',
      hideWhenCompact: true,
    },
    {
      id: 'cat',
      src: '/auth-backdrop/lime-cat-headphones.webp',
      width: 256,
      height: 256,
      size: { min: 105, fluid: '31.8vw', max: 136 },
      position: { bottom: 6, right: -18 },
      rotation: 5,
      lift: 7,
      duration: '7.5s',
      delay: '-1s',
      glow: '0 0 16px rgba(182, 255, 59, 0.42)',
      hideWhenCompact: true,
    },
  ],
  doodles: [
    {
      Icon: GraduationCap,
      size: 34,
      top: 108,
      left: 196,
      rotation: -10,
      color: '#B6FF3B',
      opacity: 0.34,
    },
    {
      Icon: Zap,
      size: 24,
      top: 52,
      right: 114,
      rotation: 12,
      color: '#38C0FF',
      opacity: 0.36,
    },
    {
      Icon: BookOpen,
      size: 30,
      top: 676,
      left: 128,
      rotation: -8,
      color: '#38C0FF',
      opacity: 0.32,
      hideWhenCompact: true,
    },
    {
      Icon: Code2,
      size: 26,
      top: 690,
      right: 132,
      rotation: 0,
      color: '#B6FF3B',
      opacity: 0.34,
      hideWhenCompact: true,
    },
    {
      Icon: MessageCircle,
      size: 24,
      top: 786,
      left: 186,
      rotation: 8,
      color: '#7F8C85',
      opacity: 0.38,
      hideWhenCompact: true,
    },
  ],
};

function viewportOffset(value: number, edge: 'top' | 'bottom' | 'left' | 'right') {
  const safeArea = `env(safe-area-inset-${edge}, 0px)`;
  return `calc(${value}px + ${safeArea})`;
}

function avatarStyle(avatar: AvatarConfig): AuthStyle {
  const position: CSSProperties = {};
  for (const edge of ['top', 'bottom', 'left', 'right'] as const) {
    const value = avatar.position[edge];
    if (value !== undefined) position[edge] = viewportOffset(value, edge);
  }
  return {
    ...position,
    '--size-min': `${avatar.size.min}px`,
    '--size-fluid': avatar.size.fluid,
    '--size-max': `${avatar.size.max}px`,
    '--rotation': `${avatar.rotation}deg`,
    '--lift': `${-avatar.lift}px`,
    '--duration': avatar.duration,
    '--delay': avatar.delay,
    '--glow': avatar.glow,
    '--compact-size': `${avatar.compactSize ?? 0}px`,
  };
}

function doodleStyle(doodle: Omit<DoodleConfig, 'Icon' | 'hideWhenCompact'>): CSSProperties {
  return {
    top: viewportOffset(doodle.top, 'top'),
    ...(doodle.left !== undefined ? { left: viewportOffset(doodle.left, 'left') } : {}),
    ...(doodle.right !== undefined ? { right: viewportOffset(doodle.right, 'right') } : {}),
    width: doodle.size,
    height: doodle.size,
    color: doodle.color,
    opacity: doodle.opacity,
    transform: `rotate(${doodle.rotation}deg)`,
  };
}

export function AuthBackdrop() {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    const updateKeyboardState = () => {
      const reducedHeight = window.innerHeight - (viewport?.height ?? window.innerHeight);
      setKeyboardOpen(
        window.matchMedia('(max-width: 767px)').matches && reducedHeight > 120
      );
    };
    const updateVisibility = () => setPaused(document.visibilityState === 'hidden');

    updateKeyboardState();
    updateVisibility();
    window.addEventListener('resize', updateKeyboardState);
    viewport?.addEventListener('resize', updateKeyboardState);
    viewport?.addEventListener('scroll', updateKeyboardState);
    document.addEventListener('visibilitychange', updateVisibility);

    return () => {
      window.removeEventListener('resize', updateKeyboardState);
      viewport?.removeEventListener('resize', updateKeyboardState);
      viewport?.removeEventListener('scroll', updateKeyboardState);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`${styles.backdrop} ${keyboardOpen ? styles.keyboardOpen : ''} ${
        paused ? styles.paused : ''
      }`}
    >
      <div className={styles.glows} />
      <div className={styles.dottedGrid} />
      {DECORATION_CONFIG.doodles.map(({ Icon, hideWhenCompact, ...doodle }, index) => (
        <Icon
          key={index}
          aria-hidden="true"
          className={`${styles.doodle} ${
            hideWhenCompact ? styles.doodleCompactHidden : ''
          }`}
          strokeWidth={1.6}
          style={doodleStyle(doodle)}
        />
      ))}
      {DECORATION_CONFIG.avatars.map((avatar) => (
        <Image
          key={avatar.id}
          src={avatar.src}
          alt=""
          aria-hidden="true"
          width={avatar.width}
          height={avatar.height}
          priority={avatar.priority}
          loading={avatar.priority ? 'eager' : 'lazy'}
          sizes="(max-width: 767px) 34vw, 1px"
          className={`${styles.avatar} ${
            styles[`avatar${avatar.id[0].toUpperCase()}${avatar.id.slice(1)}`]
          } ${
            avatar.hideWhenCompact ? styles.avatarCompactHidden : ''
          }`}
          style={avatarStyle(avatar)}
        />
      ))}
    </div>
  );
}
