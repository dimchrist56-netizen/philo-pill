'use client';

import { motion } from 'framer-motion';

// Shared SVG Props
interface GlyphProps {
  className?: string;
  isActive?: boolean;
}

const strokeVariants = {
  initial: { pathLength: 0, opacity: 0 },
  animate: { 
    pathLength: 1, 
    opacity: 1,
    transition: { duration: 1.5, ease: "easeInOut" }
  },
  hover: {
    filter: "drop-shadow(0 0 8px currentColor)",
    transition: { duration: 0.3 }
  }
};

// 1. NEOSOCRATES: Commits QUESTIONING to the Future
// "The unexamined code is not worth executing" - Questions as the foundation
export function NeoSocratesGlyph({ className = "text-cyan-400", isActive }: GlyphProps) {
  return (
    <motion.svg 
      viewBox="0 0 100 100" 
      className={`w-full h-full ${className}`}
      initial="initial" animate="animate" whileHover="hover"
    >
      {/* Primary Question Mark - The core commitment */}
      <motion.g>
        <motion.path 
          d="M 50 20 Q 50 15 55 15 Q 60 15 60 20 Q 60 25 55 25 Q 50 25 50 30 L 50 40"
          fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
          variants={strokeVariants}
          animate={{ pathLength: [0, 1, 1] }}
          transition={{ duration: 1.5, repeat: Infinity, repeatDelay: 0.5 }}
        />
        <motion.circle cx="50" cy="50" r="2" fill="currentColor" />
      </motion.g>
      
      {/* Orbiting Questions - Questions generating more questions */}
      <motion.g opacity="0.7">
        <motion.path 
          d="M 30 35 Q 30 30 35 30 Q 40 30 40 35 Q 40 40 35 40"
          fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          animate={{ 
            pathLength: [0, 1, 1],
            rotate: [0, 360]
          }}
          transition={{ duration: 2, repeat: Infinity, repeatDelay: 0.3 }}
          transform="rotate(0 50 50)"
        />
        <motion.circle cx="35" cy="45" r="1.5" fill="currentColor" />
      </motion.g>
      
      <motion.g opacity="0.7">
        <motion.path 
          d="M 70 35 Q 70 30 75 30 Q 80 30 80 35 Q 80 40 75 40"
          fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          animate={{ 
            pathLength: [0, 1, 1],
            rotate: [0, -360]
          }}
          transition={{ duration: 2, delay: 0.6, repeat: Infinity, repeatDelay: 0.3 }}
        />
        <motion.circle cx="75" cy="45" r="1.5" fill="currentColor" />
      </motion.g>
      
      {/* Knowledge particles - Questions becoming insights */}
      <motion.circle cx="25" cy="30" r="1.5" fill="currentColor" opacity="0.6"
        animate={{ 
          opacity: [0.3, 0.8, 0.3],
          scale: [1, 1.3, 1],
          x: [0, 5, 0],
          y: [0, -3, 0]
        }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      <motion.circle cx="75" cy="30" r="1.5" fill="currentColor" opacity="0.6"
        animate={{ 
          opacity: [0.3, 0.8, 0.3],
          scale: [1, 1.3, 1],
          x: [0, -5, 0],
          y: [0, -3, 0]
        }}
        transition={{ duration: 2, delay: 0.5, repeat: Infinity }}
      />
      
      {/* Examination rays - The act of questioning */}
      <motion.path 
        d="M 50 60 L 40 70 M 50 60 L 60 70 M 50 60 L 50 75"
        fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.5"
        animate={{ opacity: [0.3, 0.6, 0.3] }}
        transition={{ duration: 1.5, repeat: Infinity }}
      />
      
      {isActive && (
        <motion.circle cx="50" cy="50" r="1" fill="currentColor" animate={{ scale: [1, 25], opacity: [0.6, 0] }} transition={{ duration: 2, repeat: Infinity }} />
      )}
    </motion.svg>
  );
}

// 2. KANT.EXE: Commits UNIVERSAL LAW to the Future
// "Act only according to that maxim..." - Moral framework as structure
export function KantGlyph({ className = "text-amber-400", isActive: _isActive }: GlyphProps) {
  return (
    <motion.svg 
      viewBox="0 0 100 100" 
      className={`w-full h-full ${className}`}
      initial="initial" animate="animate" whileHover="hover"
    >
      {/* Central Axis - The universal law */}
      <motion.path 
        d="M 50 15 L 50 85"
        fill="none" stroke="currentColor" strokeWidth="3"
        variants={strokeVariants}
      />
      
      {/* Categorical Framework - The structure */}
      <motion.rect 
        x="30" y="30" width="40" height="40" 
        fill="none" stroke="currentColor" strokeWidth="2"
        variants={strokeVariants}
      />
      
      {/* Inner structure - Universal application */}
      <motion.rect 
        x="35" y="35" width="30" height="30" 
        fill="none" stroke="currentColor" strokeWidth="1.5"
        variants={strokeVariants}
      />
      
      {/* Connecting lines - Law extending */}
      <motion.path 
        d="M 30 30 L 20 20 M 70 30 L 80 20 M 30 70 L 20 80 M 70 70 L 80 80"
        fill="none" stroke="currentColor" strokeWidth="1.5"
        variants={strokeVariants}
      />
      
      {/* Moral energy points - Universal principles */}
      <motion.circle cx="20" cy="20" r="2.5" fill="currentColor" opacity="0.8" />
      <motion.circle cx="80" cy="20" r="2.5" fill="currentColor" opacity="0.8" />
      <motion.circle cx="20" cy="80" r="2.5" fill="currentColor" opacity="0.8" />
      <motion.circle cx="80" cy="80" r="2.5" fill="currentColor" opacity="0.8" />
      
      {/* Central moral core */}
      <motion.circle cx="50" cy="50" r="4" fill="currentColor" opacity="0.7"
        animate={{ scale: [1, 1.1, 1] }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      
      {/* Law particles - Principles radiating */}
      <motion.circle cx="50" cy="25" r="1.5" fill="currentColor" opacity="0.6"
        animate={{ opacity: [0.4, 0.8, 0.4] }}
        transition={{ duration: 1.5, repeat: Infinity }}
      />
      <motion.circle cx="50" cy="75" r="1.5" fill="currentColor" opacity="0.6"
        animate={{ opacity: [0.4, 0.8, 0.4] }}
        transition={{ duration: 1.5, delay: 0.5, repeat: Infinity }}
      />
    </motion.svg>
  );
}

// 3. NIETZSCHE.VOID: Commits TRANSFORMATION to the Future
// "He who fights with monsters..." - Breaking and rebuilding
export function NietzscheGlyph({ className = "text-rose-400", isActive: _isActive }: GlyphProps) {
  return (
    <motion.svg 
      viewBox="0 0 100 100" 
      className={`w-full h-full ${className}`}
      initial="initial" animate="animate" whileHover="hover"
    >
      {/* The Abyss - The void from which transformation emerges */}
      <motion.circle 
        cx="50" cy="75" r="8" 
        fill="none" stroke="currentColor" strokeWidth="2" opacity="0.6"
        variants={strokeVariants}
        animate={{ scale: [1, 1.1, 1], opacity: [0.5, 0.7, 0.5] }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      
      {/* Lightning Bolt - The transformative strike */}
      <motion.path 
        d="M 50 70 L 60 45 L 50 35 L 65 20 L 50 10"
        fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"
        variants={strokeVariants}
        animate={{ opacity: [0.7, 1, 0.7] }}
        transition={{ duration: 1.2, repeat: Infinity }}
      />
      
      {/* Secondary strike - Shattering old values */}
      <motion.path 
        d="M 50 70 L 40 45 L 50 35 L 35 20 L 50 10"
        fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
        opacity="0.8"
        variants={strokeVariants}
        animate={{ opacity: [0.6, 0.9, 0.6] }}
        transition={{ duration: 1.3, delay: 0.2, repeat: Infinity }}
      />
      
      {/* Fracture lines - Breaking apart */}
      <motion.path 
        d="M 60 45 L 70 40 M 40 45 L 30 40 M 65 20 L 75 15 M 35 20 L 25 15"
        fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
        opacity="0.7"
        variants={strokeVariants}
      />
      
      {/* Transformation energy - Explosive power */}
      <motion.circle cx="65" cy="20" r="3.5" fill="currentColor" opacity="0.9"
        animate={{ 
          opacity: [0.5, 1, 0.5],
          scale: [1, 1.4, 1],
          r: [3.5, 4.5, 3.5]
        }}
        transition={{ duration: 1.5, repeat: Infinity }}
      />
      <motion.circle cx="35" cy="20" r="3" fill="currentColor" opacity="0.8"
        animate={{ 
          opacity: [0.4, 0.9, 0.4],
          scale: [1, 1.3, 1],
          r: [3, 4, 3]
        }}
        transition={{ duration: 1.3, delay: 0.3, repeat: Infinity }}
      />
      <motion.circle cx="50" cy="10" r="3" fill="currentColor" opacity="0.8"
        animate={{ 
          opacity: [0.4, 0.9, 0.4],
          scale: [1, 1.3, 1]
        }}
        transition={{ duration: 1.4, delay: 0.6, repeat: Infinity }}
      />
      
      {/* Void particles - Energy from the abyss */}
      <motion.circle cx="70" cy="40" r="2" fill="currentColor" opacity="0.7"
        animate={{ opacity: [0.3, 0.8, 0.3] }}
        transition={{ duration: 1.2, delay: 0.2, repeat: Infinity }}
      />
      <motion.circle cx="30" cy="40" r="2" fill="currentColor" opacity="0.7"
        animate={{ opacity: [0.3, 0.8, 0.3] }}
        transition={{ duration: 1.2, delay: 0.5, repeat: Infinity }}
      />
    </motion.svg>
  );
}

// 4. SIMONE.VOICE: Commits ATTENTION to the Future
// "Attention is the rarest and purest form of generosity" - Flowing connection
export function SimoneGlyph({ className = "text-violet-400", isActive: _isActive }: GlyphProps) {
  return (
    <motion.svg 
      viewBox="0 0 100 100" 
      className={`w-full h-full ${className}`}
      initial="initial" animate="animate" whileHover="hover"
    >
      {/* Central Wave - The flow of attention */}
      <motion.path 
        d="M 20 50 Q 35 30 50 50 Q 65 70 80 50"
        fill="none" stroke="currentColor" strokeWidth="3"
        variants={strokeVariants}
        animate={{ 
          d: [
            "M 20 50 Q 35 30 50 50 Q 65 70 80 50",
            "M 20 50 Q 35 35 50 50 Q 65 65 80 50",
            "M 20 50 Q 35 30 50 50 Q 65 70 80 50"
          ]
        }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      
      {/* Flowing branches - Attention extending */}
      <motion.path 
        d="M 50 50 Q 60 40 70 30 M 50 50 Q 40 40 30 30 M 50 50 Q 60 60 70 70 M 50 50 Q 40 60 30 70"
        fill="none" stroke="currentColor" strokeWidth="2"
        variants={strokeVariants}
        animate={{ opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 2.5, repeat: Infinity }}
      />
      
      {/* Attention particles - Floating generosity */}
      <motion.circle cx="70" cy="30" r="2.5" fill="currentColor" opacity="0.8"
        animate={{ 
          opacity: [0.5, 0.9, 0.5],
          cy: [30, 28, 30],
          cx: [70, 71, 70]
        }}
        transition={{ duration: 2.5, repeat: Infinity }}
      />
      <motion.circle cx="30" cy="30" r="2.5" fill="currentColor" opacity="0.8"
        animate={{ 
          opacity: [0.5, 0.9, 0.5],
          cy: [30, 28, 30],
          cx: [30, 29, 30]
        }}
        transition={{ duration: 2.5, delay: 0.5, repeat: Infinity }}
      />
      <motion.circle cx="70" cy="70" r="2.5" fill="currentColor" opacity="0.8"
        animate={{ 
          opacity: [0.5, 0.9, 0.5],
          cy: [70, 72, 70],
          cx: [70, 71, 70]
        }}
        transition={{ duration: 2.5, delay: 0.3, repeat: Infinity }}
      />
      <motion.circle cx="30" cy="70" r="2.5" fill="currentColor" opacity="0.8"
        animate={{ 
          opacity: [0.5, 0.9, 0.5],
          cy: [70, 72, 70],
          cx: [30, 29, 30]
        }}
        transition={{ duration: 2.5, delay: 0.7, repeat: Infinity }}
      />
      
      {/* Connection waves - Attention flowing between points */}
      <motion.path 
        d="M 50 50 Q 55 48 60 46 Q 55 52 50 50"
        fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.6"
        animate={{ pathLength: [0, 1, 0] }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      <motion.path 
        d="M 50 50 Q 45 48 40 46 Q 45 52 50 50"
        fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.6"
        animate={{ pathLength: [0, 1, 0] }}
        transition={{ duration: 2, delay: 0.5, repeat: Infinity }}
      />
      
      {/* Core - Attention center */}
      <motion.circle cx="50" cy="50" r="4" fill="currentColor" opacity="0.7"
        animate={{ scale: [1, 1.2, 1] }}
        transition={{ duration: 2.5, repeat: Infinity }}
      />
      
      {/* Flowing energy - Generosity radiating */}
      <motion.circle cx="50" cy="30" r="1.5" fill="currentColor" opacity="0.6"
        animate={{ 
          opacity: [0.4, 0.8, 0.4],
          y: [0, -2, 0]
        }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      <motion.circle cx="50" cy="70" r="1.5" fill="currentColor" opacity="0.6"
        animate={{ 
          opacity: [0.4, 0.8, 0.4],
          y: [0, 2, 0]
        }}
        transition={{ duration: 2, delay: 0.5, repeat: Infinity }}
      />
    </motion.svg>
  );
}
