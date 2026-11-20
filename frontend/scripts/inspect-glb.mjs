#!/usr/bin/env node
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function inspectModel() {
  const modelPath = join(__dirname, '../public/models/saki.glb');
  const outputPath = join(__dirname, '../model-report.json');

  console.log('🔍 Inspecting SAKI GLB model...\n');

  try {
    // Load the GLB file
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    const document = await io.read(modelPath);
    
    const root = document.getRoot();
    
    // Extract scene information
    const scenes = root.listScenes().map(scene => ({
      name: scene.getName() || 'Unnamed Scene',
      nodeCount: scene.listChildren().length
    }));

    // Extract mesh information
    const meshes = root.listMeshes().map(mesh => {
      const primitives = mesh.listPrimitives();
      return {
        name: mesh.getName() || 'Unnamed Mesh',
        primitiveCount: primitives.length,
        vertexCount: primitives.reduce((sum, prim) => {
          const position = prim.getAttribute('POSITION');
          return sum + (position ? position.getCount() : 0);
        }, 0),
        hasMorphTargets: primitives.some(prim => prim.listTargets().length > 0)
      };
    });

    // Extract material information
    const materials = root.listMaterials().map(mat => ({
      name: mat.getName() || 'Unnamed Material',
      hasBaseColorTexture: !!mat.getBaseColorTexture(),
      hasNormalTexture: !!mat.getNormalTexture(),
      hasMetallicRoughnessTexture: !!mat.getMetallicRoughnessTexture(),
      alphaMode: mat.getAlphaMode(),
      doubleSided: mat.getDoubleSided()
    }));

    // Extract skeleton/bone information
    const skins = root.listSkins().map(skin => {
      const joints = skin.listJoints();
      return {
        name: skin.getName() || 'Unnamed Skin',
        jointCount: joints.length,
        joints: joints.map(joint => ({
          name: joint.getName() || 'Unnamed Joint',
          translation: joint.getTranslation(),
          rotation: joint.getRotation(),
          scale: joint.getScale()
        }))
      };
    });

    // Extract animation information
    const animations = root.listAnimations().map(anim => {
      const channels = anim.listChannels();
      const samplers = anim.listSamplers();
      
      return {
        name: anim.getName() || 'Unnamed Animation',
        duration: samplers.reduce((max, sampler) => {
          const input = sampler.getInput();
          if (!input) return max;
          const array = input.getArray();
          if (!array || array.length === 0) return max;
          return Math.max(max, array[array.length - 1]);
        }, 0),
        channelCount: channels.length,
        channels: channels.map(channel => {
          const target = channel.getTargetNode();
          return {
            targetNode: target ? target.getName() : 'Unknown',
            targetPath: channel.getTargetPath()
          };
        })
      };
    });

    // Extract morph target information
    const morphTargets = [];
    root.listMeshes().forEach(mesh => {
      mesh.listPrimitives().forEach((primitive, primIdx) => {
        const targets = primitive.listTargets();
        if (targets.length > 0) {
          morphTargets.push({
            meshName: mesh.getName() || 'Unnamed Mesh',
            primitiveIndex: primIdx,
            targetCount: targets.length,
            targets: targets.map((target, idx) => {
              const targetNames = mesh.getExtras()?.targetNames || [];
              return {
                index: idx,
                name: targetNames[idx] || `Target_${idx}`,
                hasPosition: !!target.getAttribute('POSITION'),
                hasNormal: !!target.getAttribute('NORMAL'),
                hasTangent: !!target.getAttribute('TANGENT')
              };
            })
          });
        }
      });
    });

    // Extract texture information
    const textures = root.listTextures().map(tex => ({
      name: tex.getName() || 'Unnamed Texture',
      mimeType: tex.getMimeType(),
      uri: tex.getURI() || 'embedded'
    }));

    // Compile report
    const report = {
      metadata: {
        inspectedAt: new Date().toISOString(),
        modelPath: modelPath
      },
      summary: {
        sceneCount: scenes.length,
        meshCount: meshes.length,
        materialCount: materials.length,
        textureCount: textures.length,
        skeletonCount: skins.length,
        totalBones: skins.reduce((sum, skin) => sum + skin.jointCount, 0),
        animationCount: animations.length,
        morphTargetCount: morphTargets.reduce((sum, mt) => sum + mt.targetCount, 0),
        totalVertices: meshes.reduce((sum, mesh) => sum + mesh.vertexCount, 0)
      },
      scenes,
      meshes,
      materials,
      textures,
      skins,
      animations,
      morphTargets,
      capabilities: {
        hasAnimations: animations.length > 0,
        hasSkeleton: skins.length > 0,
        hasMorphTargets: morphTargets.length > 0,
        supportsLipSync: morphTargets.some(mt => 
          mt.targets.some(t => 
            t.name.toLowerCase().includes('mouth') || 
            t.name.toLowerCase().includes('lip') ||
            t.name.toLowerCase().includes('jaw')
          )
        ),
        supportsFacialExpressions: morphTargets.some(mt =>
          mt.targets.some(t =>
            t.name.toLowerCase().includes('smile') ||
            t.name.toLowerCase().includes('blink') ||
            t.name.toLowerCase().includes('eye') ||
            t.name.toLowerCase().includes('brow')
          )
        )
      }
    };

    // Write report to file
    writeFileSync(outputPath, JSON.stringify(report, null, 2));

    // Print summary to console
    console.log('📊 Model Summary:');
    console.log('─'.repeat(50));
    console.log(`Scenes:          ${report.summary.sceneCount}`);
    console.log(`Meshes:          ${report.summary.meshCount}`);
    console.log(`Materials:       ${report.summary.materialCount}`);
    console.log(`Textures:        ${report.summary.textureCount}`);
    console.log(`Vertices:        ${report.summary.totalVertices.toLocaleString()}`);
    console.log(`Skeletons:       ${report.summary.skeletonCount}`);
    console.log(`Bones:           ${report.summary.totalBones}`);
    console.log(`Animations:      ${report.summary.animationCount}`);
    console.log(`Morph Targets:   ${report.summary.morphTargetCount}`);
    console.log();
    console.log('🎯 Capabilities:');
    console.log('─'.repeat(50));
    console.log(`Animations:      ${report.capabilities.hasAnimations ? '✓' : '✗'}`);
    console.log(`Skeleton/Bones:  ${report.capabilities.hasSkeleton ? '✓' : '✗'}`);
    console.log(`Morph Targets:   ${report.capabilities.hasMorphTargets ? '✓' : '✗'}`);
    console.log(`Lip Sync Ready:  ${report.capabilities.supportsLipSync ? '✓' : '✗'}`);
    console.log(`Facial Express.: ${report.capabilities.supportsFacialExpressions ? '✓' : '✗'}`);
    console.log();

    if (report.animations.length > 0) {
      console.log('🎬 Animations:');
      console.log('─'.repeat(50));
      report.animations.forEach(anim => {
        console.log(`  ${anim.name}: ${anim.duration.toFixed(2)}s, ${anim.channelCount} channels`);
      });
      console.log();
    }

    if (report.morphTargets.length > 0) {
      console.log('🎭 Morph Targets:');
      console.log('─'.repeat(50));
      report.morphTargets.forEach(mt => {
        console.log(`  ${mt.meshName}:`);
        mt.targets.slice(0, 10).forEach(target => {
          console.log(`    - ${target.name}`);
        });
        if (mt.targets.length > 10) {
          console.log(`    ... and ${mt.targets.length - 10} more`);
        }
      });
      console.log();
    }

    console.log(`✅ Full report saved to: ${outputPath}`);
    console.log();

  } catch (error) {
    console.error('❌ Error inspecting model:', error.message);
    process.exit(1);
  }
}

inspectModel();
