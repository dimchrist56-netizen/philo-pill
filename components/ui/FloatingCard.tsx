import { ReactNode } from "react";
import { motion } from "framer-motion";

interface FloatingCardProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
}

export function FloatingCard({ children, className = "", onClick, style }: FloatingCardProps) {
  return (
    <motion.div
      className={`rounded-2xl bg-capsule-whiteSoft text-technoText border border-capsule-line backdrop-blur-sm ${className}`}
      whileHover={{
        y: -4,
        boxShadow: "0 0 30px rgba(135, 206, 235, 0.2), 0 8px 20px rgba(0, 0, 0, 0.5)",
      }}
      transition={{ duration: 0.18, ease: [0.25, 0.1, 0.25, 1] }}
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : 'default', ...style }}
    >
      {children}
    </motion.div>
  );
}

