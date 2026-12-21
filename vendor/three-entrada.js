// three.js + os complementos que o Doorman usa, num script comum (window.THREE)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
window.THREE = { ...THREE, RoundedBoxGeometry, RoomEnvironment };
