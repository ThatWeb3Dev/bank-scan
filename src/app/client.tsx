'use client';
import dynamic from 'next/dynamic';
export default dynamic(() => import('../ui/App'), { ssr: false, loading: () => <div className="load">Loading records</div> });
