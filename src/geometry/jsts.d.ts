declare module 'jsts/org/locationtech/jts/geom/GeometryFactory' {
  export default class GeometryFactory {
    createPolygon(shell?: unknown, holes?: unknown[]): JtsGeometry;
    createMultiPolygon(polygons?: JtsGeometry[]): JtsGeometry;
    createLinearRing(coords: JtsCoordinate[]): unknown;
    createLineString(coords: JtsCoordinate[]): JtsGeometry;
    createPoint(coord: JtsCoordinate): JtsGeometry;
  }
}

declare module 'jsts/org/locationtech/jts/geom/Coordinate' {
  export default class Coordinate {
    x: number;
    y: number;
    constructor(x: number, y: number);
  }
}

declare module 'jsts/org/locationtech/jts/operation/valid/IsValidOp' {
  export default class IsValidOp {
    constructor(geom: JtsGeometry);
    isValid(): boolean;
    getValidationError(): {
      getMessage(): string;
      getErrorType(): number;
      getCoordinate(): { x: number; y: number } | null;
    } | null;
  }
}

declare module 'jsts/org/locationtech/jts/operation/buffer/BufferOp' {
  export default class BufferOp {
    static bufferOp(geom: JtsGeometry, distance: number, params?: unknown): JtsGeometry;
  }
}

declare module 'jsts/org/locationtech/jts/operation/buffer/BufferParameters' {
  export default class BufferParameters {
    static CAP_FLAT: number;
    static JOIN_MITRE: number;
    setEndCapStyle(style: number): void;
    setJoinStyle(style: number): void;
    setMitreLimit(limit: number): void;
    setQuadrantSegments(quadSegs: number): void;
  }
}

declare module 'jsts/org/locationtech/jts/operation/relate/RelateOp' {
  export default class RelateOp {
    static contains(a: JtsGeometry, b: JtsGeometry): boolean;
  }
}

declare module 'jsts/org/locationtech/jts/operation/overlay/OverlayOp' {
  export default class OverlayOp {
    static INTERSECTION: number;
    static UNION: number;
    static DIFFERENCE: number;
    static SYMDIFFERENCE: number;
    static overlayOp(a: JtsGeometry, b: JtsGeometry, opCode: number): JtsGeometry;
  }
}

interface JtsCoordinate {
  x: number;
  y: number;
}

interface JtsGeometry {
  getGeometryType(): string;
  isEmpty(): boolean;
  getArea(): number;
  getLength(): number;
  getCoordinates(): JtsCoordinate[];
  getNumGeometries(): number;
  getGeometryN(n: number): JtsGeometry;
  getExteriorRing(): { getCoordinates(): JtsCoordinate[] };
  getNumInteriorRing(): number;
  getInteriorRingN(n: number): { getCoordinates(): JtsCoordinate[] };
  contains(other: JtsGeometry): boolean;
  intersection(other: JtsGeometry): JtsGeometry;
  difference(other: JtsGeometry): JtsGeometry;
  distance(other: JtsGeometry): number;
}
