import type { ViewerLocationMapProps } from './useViewerLocation';
import { useEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './mapFallback.css';
import { equatorPaths, equatorKilometers } from './creditLedger';

type Position = { longitude: number; latitude: number };
type Line = { coordinates: number[][] };
export type RasterActivity = {
  id: string; name: string; trail_name: string | null; pfp_type: string | null;
  geometry_simplified_medium?: Line | null; geometry_geojson?: Line | null;
};
export type RasterJourney = { name: string; color: string; paths: number[][][]; progressPaths: number[][][] };
type Props<T extends RasterActivity> = ViewerLocationMapProps & {
  activities: T[]; journeys: RasterJourney[];
  positions: { activity: T; position: Position }[];
  selectedActivityId: string | null;
  focusActivityId: string | null; focusActivityKey: number;
  focusProgressActivityId: string | null; focusProgressActivityKey: number;
  onSelect: (activity: T, mode: 'story' | 'progress') => void;
  onReady: (ready: boolean) => void;
  extraCredit?: { earned: number; transferred: number };
  onCreditOpen?: () => void;
};
const color = (activity: RasterActivity) => activity.pfp_type === 'Far Point Trail' ? '#a6e031' : '#33c6ff';
function label(text: string) { const span=document.createElement('span');span.textContent=text;return span; }
function pathsOf(activity: RasterActivity): L.LatLngTuple[] {
  return (activity.geometry_simplified_medium ?? activity.geometry_geojson)?.coordinates
    .filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0])<=180 && Math.abs(p[1])<=90)
    .map(p => [p[1],p[0]] as L.LatLngTuple) ?? [];
}

export default function RasterMap<T extends RasterActivity>(props: Props<T>) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const routes = useRef<L.LayerGroup | null>(null);
  const markers = useRef<L.LayerGroup | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  const [ready, setReady] = useState(false);
  const [tileMessage, setTileMessage] = useState('');
  useEffect(() => {
    if (!host.current) return;
    const view = L.map(host.current, { preferCanvas:false, zoomControl:true }).setView([-42.905573,171.625734],5);
    map.current=view;
    const satellite=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom:19, attribution:'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    }).addTo(view);
    const streets=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    L.control.scale({imperial:false}).addTo(view);
    let errors=0, loaded=false, switched=false;
    satellite.on('tileload',()=>{loaded=true;setTileMessage('');});
    satellite.on('tileerror',()=>{
      if (!loaded && ++errors>=3 && !switched) {
        switched=true;view.removeLayer(satellite);streets.addTo(view);
        setTileMessage('Satellite imagery is unavailable. Showing the street map instead.');
      }
    });
    streets.on('tileerror',()=>setTileMessage('Map tiles could not load. Check your connection. Activity lines and the rest of the site remain available.'));
    routes.current=L.layerGroup().addTo(view);
    markers.current=L.layerGroup().addTo(view);
    const visibility=()=>{
      if (!markers.current) return;
      if(view.getZoom()>=6) markers.current.addTo(view);else view.removeLayer(markers.current);
    };
    view.on('zoomend',visibility);visibility();
    const resize=new ResizeObserver(()=>view.invalidateSize({pan:false}));resize.observe(host.current);
    setReady(true);callbacks.current.onReady(true);
    return()=>{resize.disconnect();view.remove();map.current=null;routes.current=null;markers.current=null;};
  },[]);

  useEffect(()=>{
    if(!ready||!map.current||!routes.current||!markers.current)return;
    routes.current.clearLayers();markers.current.clearLayers();
    const toLatLng=(paths:number[][][])=>paths.map(path=>path.map(([lon,lat])=>[lat,lon] as L.LatLngTuple));
    if (props.extraCredit) {
      L.polyline(toLatLng(equatorPaths(0, equatorKilometers)), {color:'#f6b750',weight:2,opacity:.16,dashArray:'6 8',interactive:false}).addTo(routes.current);
      for (const [start, end, shade] of [[0, props.extraCredit.transferred, '#8d6940'], [props.extraCredit.transferred, props.extraCredit.earned, '#f6b750']] as const) {
        const paths = toLatLng(equatorPaths(start, end));
        if (!paths.length) continue;
        L.polyline(paths, {color:shade,weight:7}).bindTooltip('Extra Credit').on('click', () => callbacks.current.onCreditOpen?.()).addTo(routes.current);
        // A transparent stroke gives the narrow progress line a larger touch target.
        L.polyline(paths, {color:shade,weight:24,opacity:0}).bindTooltip('Extra Credit').on('click', () => callbacks.current.onCreditOpen?.()).addTo(routes.current);
      }
    }
    for(const journey of props.journeys){
      L.polyline(toLatLng(journey.paths),{color:journey.color,weight:3,opacity:.4,interactive:false}).addTo(routes.current);
      L.polyline(toLatLng(journey.progressPaths),{color:journey.color,weight:7,opacity:1,interactive:false}).addTo(routes.current);
    }
    // Selected lines go last so they remain visible above overlapping tracks.
    const sorted=[...props.activities].sort((a,b)=>Number(a.id===props.selectedActivityId)-Number(b.id===props.selectedActivityId));
    for(const activity of sorted){
      const points=pathsOf(activity);if(points.length<2)continue;
      L.polyline(points,{color:activity.id===props.selectedActivityId?'#ffdc46':color(activity),weight:activity.id===props.selectedActivityId?7:4})
        .bindTooltip(label(activity.trail_name||activity.name)).on('click',()=>callbacks.current.onSelect(activity,'story')).addTo(routes.current);
    }
    for(const {activity,position} of props.positions){
      L.circleMarker([position.latitude,position.longitude],{radius:activity.id===props.selectedActivityId?8:6,color:color(activity),fillColor:'#fff',fillOpacity:1,weight:3})
        .bindTooltip(label(activity.trail_name||activity.name)).on('click',()=>{
          map.current?.setView([position.latitude,position.longitude],12,{animate:false});
          callbacks.current.onSelect(activity,'progress');
        }).addTo(markers.current);
    }
  },[ready,props.activities,props.journeys,props.positions,props.selectedActivityId,props.extraCredit]);

  useEffect(()=>{
    if(!ready||!props.focusActivityId||!props.focusActivityKey)return;
    const activity=props.activities.find(a=>a.id===props.focusActivityId);if(!activity)return;
    const points=pathsOf(activity);if(points.length)map.current?.fitBounds(L.latLngBounds(points),{padding:[30,30],maxZoom:16,animate:false});
  },[ready,props.focusActivityId,props.focusActivityKey,props.activities]);
  useEffect(()=>{
    if(!ready||!props.focusProgressActivityId||!props.focusProgressActivityKey)return;
    const point=props.positions.find(p=>p.activity.id===props.focusProgressActivityId)?.position;
    if(point)map.current?.setView([point.latitude,point.longitude],12,{animate:false});
  },[ready,props.focusProgressActivityId,props.focusProgressActivityKey,props.positions]);
  useEffect(() => {
    if (!ready || !map.current || !props.viewerLocation) return;
    const { latitude, longitude, accuracy } = props.viewerLocation;
    const marker = L.marker([latitude, longitude], {
      icon: L.divIcon({ className: 'viewer-location-icon', html: '<span class="viewer-location-dot" role="img" aria-label="Your current location"></span>',
        iconSize: [16,16], iconAnchor: [8,8] }),
      interactive: false, zIndexOffset: 1000,
    }).addTo(map.current);
    marker.bindTooltip(`Your location (accuracy approximately ${Math.round(accuracy)} m)`);
    return () => { marker.remove(); };
  }, [ready, props.viewerLocation]);
  const lastLocationFocus = useRef(0);
  useEffect(() => {
    if (!ready || !props.viewerLocation || !props.locationFocusKey || lastLocationFocus.current === props.locationFocusKey) return;
    lastLocationFocus.current = props.locationFocusKey;
    const { latitude, longitude, accuracy } = props.viewerLocation;
    const bounds = L.latLng(latitude, longitude).toBounds(Math.max(500, accuracy * 4));
    map.current?.fitBounds(bounds, { padding: [40,40], maxZoom: 16, animate: false });
  }, [ready, props.viewerLocation, props.locationFocusKey]);
  return <><div ref={host} className='raster-map' role='region' aria-label='2D activity map' />
    {tileMessage&&<p role='status' className='raster-map-status'>{tileMessage}</p>}</>;
}
