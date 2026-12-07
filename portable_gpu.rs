use std::sync::{OnceLock, mpsc};
use wgpu::{util::DeviceExt, BufferUsages as Usage};

struct Matcher {
    device: wgpu::Device,
    queue: wgpu::Queue,
    pipeline: wgpu::ComputePipeline,
}

impl Matcher {
    fn new() -> Option<Self> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
            backends: wgpu::Backends::METAL | wgpu::Backends::VULKAN,
            ..Default::default()
        });
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            ..Default::default()
        }))?;
        if adapter.get_info().device_type == wgpu::DeviceType::Cpu &&
            std::env::var_os("ECS3D_TEST_SOFTWARE_GPU").is_none() { return None; }
        let (device,queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default(),None)).ok()?;
        let module = device.create_shader_module(wgpu::include_wgsl!("tools/match.wgsl"));
        let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: None, layout: None, module: &module, entry_point: "main",
        });
        Some(Self {device,queue,pipeline})
    }

    fn render(&self, geometry:&[u32;8], left:&[[f32;4]], right:&[[f32;4]]) -> Option<Vec<[f32;4]>> {
        let device=&self.device;
        let size=u64::from(geometry[2])*u64::from(geometry[3])*16;
        let limit=u64::from(device.limits().max_storage_buffer_binding_size);
        if size>limit || left.len() as u64*16>limit { return None; }
        let input=|contents,usage| device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label:None, contents, usage
        });
        let uniform=input(bytemuck::cast_slice(geometry),Usage::UNIFORM);
        let first=input(bytemuck::cast_slice(left),Usage::STORAGE);
        let second=input(bytemuck::cast_slice(right),Usage::STORAGE);
        let buffer=|usage| device.create_buffer(&wgpu::BufferDescriptor {
            label:None,size,usage,mapped_at_creation:false
        });
        let output=buffer(Usage::STORAGE|Usage::COPY_SRC);
        let readback=buffer(Usage::MAP_READ|Usage::COPY_DST);
        let entries:Vec<_>=[&uniform,&first,&second,&output].into_iter().enumerate()
            .map(|(index,b)|wgpu::BindGroupEntry {binding:index as u32,resource:b.as_entire_binding()}).collect();
        let group=device.create_bind_group(&wgpu::BindGroupDescriptor {
            label:None,layout:&self.pipeline.get_bind_group_layout(0),entries:&entries
        });
        let mut encoder=device.create_command_encoder(&Default::default());
        {
            let mut pass=encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0,&group,&[]);
            pass.dispatch_workgroups(geometry[2].div_ceil(8),geometry[3].div_ceil(8),1);
        }
        encoder.copy_buffer_to_buffer(&output,0,&readback,0,size);
        self.queue.submit(Some(encoder.finish()));
        let slice=readback.slice(..);
        let (sender,receiver)=mpsc::channel();
        slice.map_async(wgpu::MapMode::Read,move |result| {let _=sender.send(result);});
        device.poll(wgpu::Maintain::Wait);
        receiver.recv().ok()?.ok()?;
        let mapped = slice.get_mapped_range();
        let pixels = bytemuck::cast_slice::<u8, [f32; 4]>(&mapped).to_vec();
        Some(pixels)
    }
}

pub fn render(geometry:&[u32;8],left:&[[f32;4]],right:&[[f32;4]]) -> Option<Vec<[f32;4]>> {
    static MATCHER:OnceLock<Option<Matcher>>=OnceLock::new();
    // A missing driver or rejected dispatch must allow automatic CPU fallback.
    std::panic::catch_unwind(|| MATCHER.get_or_init(Matcher::new).as_ref()?.render(geometry,left,right))
        .ok().flatten()
}
