import { useEffect, useRef } from "react";
import * as THREE from "three";

export default function InteractivePortrait() {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const animationFrameRef = useRef<number>();

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    const gu = {
      time: { value: 0 },
      dTime: { value: 0 },
      aspect: { value: width / height },
    };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    const camera = new THREE.OrthographicCamera(
      width / -2,
      width / 2,
      height / 2,
      height / -2,
      0.1,
      1000
    );
    camera.position.z = 1;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    class Blob {
      renderer: THREE.WebGLRenderer;
      rtA: THREE.WebGLRenderTarget;
      rtB: THREE.WebGLRenderTarget;
      currentRT: THREE.WebGLRenderTarget;
      nextRT: THREE.WebGLRenderTarget;
      fbTexture: { value: THREE.Texture };
      uniforms: {
        pointer: { value: THREE.Vector2 };
        pointerDown: { value: number };
        pointerRadius: { value: number };
        pointerDuration: { value: number };
      };
      rtScene: THREE.Mesh;
      rtCamera: THREE.OrthographicCamera;

      constructor(renderer: THREE.WebGLRenderer) {
        this.renderer = renderer;

        this.rtA = new THREE.WebGLRenderTarget(width, height, {
          type: THREE.HalfFloatType,
        });
        this.rtB = new THREE.WebGLRenderTarget(width, height, {
          type: THREE.HalfFloatType,
        });

        this.currentRT = this.rtA;
        this.nextRT = this.rtB;
        this.fbTexture = { value: this.currentRT.texture };

        this.uniforms = {
          pointer: { value: new THREE.Vector2().setScalar(10) },
          pointerDown: { value: 1 },
          pointerRadius: { value: 0.12 },
          pointerDuration: { value: 0.8 },
        };

        const updatePointer = (clientX: number, clientY: number) => {
          const rect = container.getBoundingClientRect();
          const currentWidth = rect.width;
          const currentHeight = rect.height;
          this.uniforms.pointer.value.x =
            ((clientX - rect.left) / currentWidth) * 2 - 1;
          this.uniforms.pointer.value.y =
            -((clientY - rect.top) / currentHeight) * 2 + 1;
        };

        const handleMouseMove = (event: MouseEvent) => {
          updatePointer(event.clientX, event.clientY);
        };

        const handleTouchMove = (event: TouchEvent) => {
          event.preventDefault();
          if (event.touches.length > 0) {
            const touch = event.touches[0];
            updatePointer(touch.clientX, touch.clientY);
          }
        };

        const resetPointer = () => {
          this.uniforms.pointer.value.setScalar(10);
        };

        container.addEventListener("mousemove", handleMouseMove);
        container.addEventListener("mouseleave", resetPointer);
        container.addEventListener("touchmove", handleTouchMove, { passive: false });
        container.addEventListener("touchend", resetPointer);
        container.addEventListener("touchcancel", resetPointer);

        const rtMaterial = new THREE.MeshBasicMaterial();
        rtMaterial.defines = { USE_UV: "" };

        rtMaterial.onBeforeCompile = (shader) => {
          shader.uniforms.dTime = gu.dTime;
          shader.uniforms.aspect = gu.aspect;
          shader.uniforms.pointer = this.uniforms.pointer;
          shader.uniforms.pointerDown = this.uniforms.pointerDown;
          shader.uniforms.pointerRadius = this.uniforms.pointerRadius;
          shader.uniforms.pointerDuration = this.uniforms.pointerDuration;
          shader.uniforms.fbTexture = this.fbTexture;
          shader.uniforms.time = gu.time;

          shader.fragmentShader = `
            uniform float dTime, aspect, pointerDown, pointerRadius, pointerDuration, time;
            uniform vec2 pointer;
            uniform sampler2D fbTexture;
            float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
            float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);float a=hash(i);float b=hash(i+vec2(1.,0.));float c=hash(i+vec2(0.,1.));float d=hash(i+vec2(1.,1.));return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
            ${shader.fragmentShader}
          `.replace(
            `#include <color_fragment>`,
            `#include <color_fragment>
            float rVal = texture2D(fbTexture, vUv).r;
            rVal -= clamp(dTime / pointerDuration, 0., 0.05);

            vec2 uv = (vUv - 0.5) * 2. * vec2(aspect, 1.);
            vec2 mouse = pointer * vec2(aspect, 1.);
            float dist = length(uv - mouse);

            float wave = sin(dist * 80.0 - time * 8.0) * 0.5 + 0.5;
            float waveStrength = (1.0 - smoothstep(0.0, pointerRadius * 1.5, dist)) * wave;

            float f = 1. - smoothstep(pointerRadius*0.2, pointerRadius, dist);
            f += waveStrength * 0.6;

            rVal = clamp(rVal + f, 0., 1.);

            diffuseColor.rgb = vec3(rVal);
            `
          );
        };

        this.rtScene = new THREE.Mesh(
          new THREE.PlaneGeometry(2, 2),
          rtMaterial
        );
        this.rtCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      }

      render() {
        this.fbTexture.value = this.currentRT.texture;

        this.renderer.setRenderTarget(this.nextRT);
        this.renderer.render(this.rtScene, this.rtCamera);
        this.renderer.setRenderTarget(null);

        const temp = this.currentRT;
        this.currentRT = this.nextRT;
        this.nextRT = temp;
      }

      resize(newWidth: number, newHeight: number) {
        this.rtA.setSize(newWidth, newHeight);
        this.rtB.setSize(newWidth, newHeight);
      }
    }

    const blob = new Blob(renderer);

    const textureLoader = new THREE.TextureLoader();
    const baseTexture = textureLoader.load(
      "/images/1.png",
      (texture) => {
        updateImageGeometry(texture);
      }
    );

    const helmetTexture = textureLoader.load("/images/2.png");

    baseTexture.colorSpace = THREE.SRGBColorSpace;
    helmetTexture.colorSpace = THREE.SRGBColorSpace;

    const baseImageMaterial = new THREE.MeshBasicMaterial({
      map: baseTexture,
      transparent: true,
      alphaTest: 0.0,
    });
    const baseImage = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      baseImageMaterial
    );
    scene.add(baseImage);

    const bgPlaneMaterial = new THREE.MeshBasicMaterial({
      color: 0xa1f1a,
      transparent: true,
    });
    bgPlaneMaterial.defines = { USE_UV: "" };

    bgPlaneMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.texBlob = { value: blob.currentRT.texture };
      shader.uniforms.time = gu.time;

      let vertexShader = shader.vertexShader;
      vertexShader = vertexShader.replace(
        "void main() {",
        "varying vec4 vPosProj;\nvoid main() {"
      );
      vertexShader = vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvPosProj = gl_Position;"
      );
      shader.vertexShader = vertexShader;

      shader.fragmentShader = `
        uniform sampler2D texBlob;
        uniform float time;
        varying vec4 vPosProj;

        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
        float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);float a=hash(i);float b=hash(i+vec2(1.,0.));float c=hash(i+vec2(0.,1.));float d=hash(i+vec2(1.,1.));return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}

        float fbm(vec2 p) {
            float value = 0.0;
            float amplitude = 0.5;
            for (int i = 0; i < 4; i++) {
                value += amplitude * noise(p);
                p *= 2.1;
                amplitude *= 0.3;
            }
            return value;
        }

        ${shader.fragmentShader}
      `.replace(
        `#include <clipping_planes_fragment>`,
        `
        vec2 blobUV=((vPosProj.xy/vPosProj.w)+1.)*0.5;
        vec4 blobData=texture(texBlob,blobUV);
        if(blobData.r<0.02)discard;

        vec3 colorBg = vec3(1.0);
        vec3 colorSoftShape = vec3(0.92);
        vec3 colorLine = vec3(0.8);

        vec2 uv = vUv * 3.5;

        vec2 distortionField = vUv * 2.0;
        float distortion = fbm(distortionField + time * 0.2);

        float distortionStrength = 0.7;
        vec2 warpedUv = uv + (distortion - 0.5) * distortionStrength;

        float n = fbm(warpedUv);

        float softShapeMix = smoothstep(0.1, 0.9, sin(n * 3.0));
        vec3 baseColor = mix(colorBg, colorSoftShape, softShapeMix);
        float linePattern = fract(n * 15.0);
        float lineMix = 1.0 - smoothstep(0.49, 0.51, linePattern);
        vec3 finalColor = mix(baseColor, colorLine, lineMix);

        diffuseColor.rgb = finalColor;
        #include <clipping_planes_fragment>
        `
      );
    };

    const bgPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      bgPlaneMaterial
    );
    scene.add(bgPlane);

    const helmetImageMaterial = new THREE.MeshBasicMaterial({
      map: helmetTexture,
      transparent: true,
      alphaTest: 0.0,
    });

    helmetImageMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.texBlob = { value: blob.currentRT.texture };
      let vertexShader = shader.vertexShader;

      vertexShader = vertexShader.replace(
        "void main() {",
        "varying vec4 vPosProj;\nvoid main() {"
      );
      vertexShader = vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvPosProj = gl_Position;"
      );
      shader.vertexShader = vertexShader;
      shader.fragmentShader = `
        uniform sampler2D texBlob; varying vec4 vPosProj;
        ${shader.fragmentShader}
      `.replace(
        `#include <clipping_planes_fragment>`,
        `
        vec2 blobUV=((vPosProj.xy/vPosProj.w)+1.)*0.5;
        vec4 blobData=texture(texBlob,blobUV);
        if(blobData.r<0.02)discard;
        #include <clipping_planes_fragment>
        `
      );
    };

    const helmetImage = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      helmetImageMaterial
    );
    scene.add(helmetImage);

    baseImage.position.z = 0.0;
    bgPlane.position.z = 0.05;
    helmetImage.position.z = 0.1;

    const updateImageGeometry = (texture: THREE.Texture) => {
      const currentWidth = container.clientWidth;
      const currentHeight = container.clientHeight;
      const img = texture.image;
      const imgAspect = img.width / img.height;
      const containerAspect = currentWidth / currentHeight;
      let planeWidth, planeHeight;

      if (imgAspect > containerAspect) {
        planeWidth = currentWidth;
        planeHeight = currentWidth / imgAspect;
      } else {
        planeHeight = currentHeight;
        planeWidth = currentHeight * imgAspect;
      }

      baseImage.geometry.dispose();
      baseImage.geometry = new THREE.PlaneGeometry(planeWidth, planeHeight);
      helmetImage.geometry.dispose();
      helmetImage.geometry = new THREE.PlaneGeometry(planeWidth, planeHeight);
    };

    const clock = new THREE.Clock();
    let t = 0;

    const animate = () => {
      const dt = clock.getDelta();
      t += dt;
      gu.time.value = t;
      gu.dTime.value = dt;
      blob.render();
      renderer.render(scene, camera);
      animationFrameRef.current = requestAnimationFrame(animate);
    };

    animate();

    const handleResize = () => {
      const newWidth = container.clientWidth;
      const newHeight = container.clientHeight;

      camera.left = newWidth / -2;
      camera.right = newWidth / 2;
      camera.top = newHeight / 2;
      camera.bottom = newHeight / -2;
      camera.updateProjectionMatrix();

      renderer.setSize(newWidth, newHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

      gu.aspect.value = newWidth / newHeight;

      blob.resize(newWidth, newHeight);

      if (baseTexture.image) {
        updateImageGeometry(baseTexture);
      }

      bgPlane.geometry.dispose();
      bgPlane.geometry = new THREE.PlaneGeometry(newWidth, newHeight);
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      if (animationFrameRef.current)
        cancelAnimationFrame(animationFrameRef.current);
      if (rendererRef.current) {
        container.removeChild(rendererRef.current.domElement);
        rendererRef.current.dispose();
      }
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (object.material) {
            if (Array.isArray(object.material)) {
              object.material.forEach((material) => material.dispose());
            } else {
              object.material.dispose();
            }
          }
        }
      });
      baseTexture.dispose();
      helmetTexture.dispose();
      blob.rtA.dispose();
      blob.rtB.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 w-full h-full bg-white cursor-crosshair overflow-hidden"
      style={{ touchAction: "none" }}
    >
      {/* <img 
        src="/images/inspired-by-lando-norris.png"
        alt="Inspired by Lando Norris"
        className="absolute bottom-2 left-2 sm:bottom-4 sm:left-4 z-10 pointer-events-none w-20 sm:w-24 md:w-28 lg:w-32 h-auto"
      />*/}
    </div>
  );
}
